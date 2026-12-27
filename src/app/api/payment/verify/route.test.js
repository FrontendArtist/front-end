import { POST, GET } from './route';
import { verifySepTransaction, reverseSepTransaction } from '@/lib/sepPayment';
import {
  findAttempt,
  claimAttempt,
  updateAttempt,
  confirmGatewayTopUp,
  getTopUpConfirmation,
  cancelGatewayTopUp,
  recordGatewayOutcome,
  deliverGatewayOutcome,
} from '@/lib/gatewayTopUp';

jest.mock('next/server', () => ({
  NextResponse: { redirect: jest.fn((url, status) => ({ url, status })) },
}));
jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }));
jest.mock('@/lib/sepPayment', () => ({
  verifySepTransaction: jest.fn(),
  reverseSepTransaction: jest.fn(),
  getSepErrorMessage: jest.fn((code) => `SEP Error ${code}`),
  SEP_TERMINAL_ID: 'test-terminal',
}));
jest.mock('@/lib/gatewayTopUp', () => ({
  findAttempt: jest.fn(),
  claimAttempt: jest.fn(),
  updateAttempt: jest.fn(),
  getTopUpConfirmation: jest.fn(),
  confirmGatewayTopUp: jest.fn(),
  cancelGatewayTopUp: jest.fn(),
  recordGatewayOutcome: jest.fn(),
  deliverGatewayOutcome: jest.fn(),
  isConfirmedTopUp: jest.fn((topUpOrStatus) => {
    const status = typeof topUpOrStatus === 'object' ? topUpOrStatus?.status : topUpOrStatus;
    return String(status || '').trim().toLowerCase() === 'confirmed';
  }),
}));

const attempt = {
  documentId: 'attempt-doc',
  resNum: 'TR-12345678',
  topUpRequestId: 'topup-id',
  amountRial: 10000,
  status: 'token_issued',
};

function createPostRequest(formDataEntries) {
  const map = new Map(formDataEntries);
  return {
    method: 'POST',
    url: 'https://tarhelahi.ir/api/payment/verify',
    headers: {
      get: (name) =>
        name === 'content-type'
          ? 'application/x-www-form-urlencoded'
          : name === 'host'
          ? 'tarhelahi.ir'
          : null,
    },
    formData: async () => map,
  };
}

function callback(overrides = []) {
  const defaultEntries = [
    ['State', 'OK'],
    ['Status', '2'],
    ['ResNum', attempt.resNum],
    ['RefNum', 'BANK-REF'],
    ['TerminalId', 'test-terminal'],
  ];
  const merged = new Map(defaultEntries);
  for (const [k, v] of overrides) {
    if (v === undefined) merged.delete(k);
    else merged.set(k, v);
  }
  return POST(createPostRequest([...merged.entries()]));
}

beforeEach(() => {
  jest.clearAllMocks();
  findAttempt.mockResolvedValue({ ...attempt });
  claimAttempt.mockResolvedValue(true);
  updateAttempt.mockImplementation(async (current, data) => ({ ...current, ...data }));
  confirmGatewayTopUp.mockResolvedValue({ ok: true, status: 200, data: {} });
  cancelGatewayTopUp.mockResolvedValue({ ok: true, status: 200, data: {} });
  getTopUpConfirmation.mockResolvedValue({
    status: 'Pending',
    amountRial: 10000,
    externalTransactionId: null,
  });
  recordGatewayOutcome.mockImplementation(async (_attempt, outcome) => ({
    eventId: 'event-1', result: outcome,
  }));
  deliverGatewayOutcome.mockResolvedValue({ ok: true, accepted: true, status: 200, data: {} });
});

describe('SEP TopUp Verification Flow', () => {
  test.each(['missing', 'unavailable'])('top-up lookup %s remains pending without falling into legacy order verification', async (mode) => {
    if (mode === 'missing') findAttempt.mockResolvedValueOnce(null);
    else findAttempt.mockRejectedValueOnce(new Error('Strapi unavailable'));
    const response = await callback();
    expect(new URL(response.url).searchParams.get('status')).toBe('pending_sync');
    expect(verifySepTransaction).not.toHaveBeenCalled();
    expect(reverseSepTransaction).not.toHaveBeenCalled();
    expect(recordGatewayOutcome).not.toHaveBeenCalled();
  });

  test('transient bank verification keeps the top-up identifier and returns pending', async () => {
    verifySepTransaction.mockResolvedValue({ success: false, resultCode: -999 });
    const response = await callback();
    const query = new URL(response.url).searchParams;
    expect(query.get('status')).toBe('pending_sync');
    expect(query.get('topUpId')).toBe(attempt.topUpRequestId);
    expect(reverseSepTransaction).not.toHaveBeenCalled();
  });

  test('verified payment confirms the matching TopUp once', async () => {
    verifySepTransaction.mockResolvedValue({
      success: true,
      resultCode: 0,
      transactionDetail: { RefNum: 'BANK-REF', RRN: 'BANK-RRN', StraceNo: 'BANK-TRACE', TerminalNumber: 'test-terminal', OrginalAmount: 10000, AffectiveAmount: 10000 },
    });

    const response = await callback();

    const redirectUrl = new URL(response.url);
    expect(redirectUrl.searchParams.get('status')).toBe('success');
    expect(redirectUrl.searchParams.get('topUpId')).toBe(attempt.topUpRequestId);
    expect(redirectUrl.searchParams.get('traceNo')).toBe('BANK-TRACE');
    expect(redirectUrl.searchParams.get('refNum')).toBeNull();
    expect(claimAttempt).toHaveBeenCalledWith(attempt.resNum, expect.any(String));
    expect(recordGatewayOutcome).toHaveBeenCalledWith(expect.anything(),
      expect.objectContaining({ stage: 'verify', kind: 'Verified', bankTransactionId: 'BANK-REF',
        bankReferenceNumber: 'BANK-RRN', originalAmountRial: 10000, affectiveAmountRial: 10000 }));
    expect(deliverGatewayOutcome).toHaveBeenCalled();
    expect(updateAttempt).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ status: 'confirmed' }));
  });

  test('amount mismatch reverses without confirming TopUp', async () => {
    verifySepTransaction.mockResolvedValue({
      success: true,
      resultCode: 0,
      transactionDetail: { RefNum: 'BANK-REF', RRN: 'BANK-RRN', TerminalNumber: 'test-terminal', OrginalAmount: 9999, AffectiveAmount: 9999 },
    });
    reverseSepTransaction.mockResolvedValue({ success: true, resultCode: 0 });

    const response = await callback();

    expect(new URL(response.url).searchParams.get('status')).toBe('failed');
    expect(confirmGatewayTopUp).not.toHaveBeenCalled();
    expect(reverseSepTransaction).toHaveBeenCalledWith({ refNum: 'BANK-REF', terminalNumber: 'test-terminal' });
    expect(updateAttempt).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ status: 'reversed' }));
  });

  test('confirmed callback does not verify or settle again', async () => {
    findAttempt.mockResolvedValue({ ...attempt, status: 'confirmed', refNum: 'BANK-REF' });

    const response = await callback();

    expect(new URL(response.url).searchParams.get('status')).toBe('success');
    expect(verifySepTransaction).not.toHaveBeenCalled();
    expect(confirmGatewayTopUp).not.toHaveBeenCalled();
  });

  test('direct GET request does not mutate attempt or cancel or verify', async () => {
    const getReq = {
      method: 'GET',
      url: `https://tarhelahi.ir/api/payment/verify?ResNum=${attempt.resNum}&State=CanceledByUser`,
      headers: { get: (name) => (name === 'host' ? 'tarhelahi.ir' : null) },
    };

    const response = await GET(getReq);

    expect(new URL(response.url).searchParams.get('status')).toBe('pending_sync');
    expect(updateAttempt).not.toHaveBeenCalled();
    expect(cancelGatewayTopUp).not.toHaveBeenCalled();
    expect(verifySepTransaction).not.toHaveBeenCalled();
  });

  test('direct GET request for confirmed attempt returns success without mutation', async () => {
    findAttempt.mockResolvedValue({ ...attempt, status: 'confirmed', refNum: 'BANK-REF', rrn: 'BANK-RRN' });
    const getReq = {
      method: 'GET',
      url: `https://tarhelahi.ir/api/payment/verify?ResNum=${attempt.resNum}`,
      headers: { get: (name) => (name === 'host' ? 'tarhelahi.ir' : null) },
    };

    const response = await GET(getReq);

    const redirectUrl = new URL(response.url);
    expect(redirectUrl.searchParams.get('status')).toBe('success');
    expect(redirectUrl.searchParams.get('traceNo')).toBe('BANK-RRN');
    expect(redirectUrl.searchParams.get('refNum')).toBeNull();
    expect(updateAttempt).not.toHaveBeenCalled();
  });

  test('legitimate user cancellation reports to ByeMoney and updates status to cancelled', async () => {
    const response = await callback([
      ['State', 'CanceledByUser'],
      ['Status', '1'],
      ['RefNum', undefined],
    ]);

    expect(new URL(response.url).searchParams.get('status')).toBe('cancel');
    expect(recordGatewayOutcome).toHaveBeenCalledWith(expect.anything(),
      expect.objectContaining({ stage: 'callback', kind: 'Unpaid' }));
    expect(updateAttempt).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ status: 'cancelled', lastError: 'CanceledByUser' })
    );
    expect(verifySepTransaction).not.toHaveBeenCalled();
  });

  test('user cancellation does NOT cancel if already Confirmed in ByeMoney', async () => {
    getTopUpConfirmation.mockResolvedValue({
      status: 'Confirmed',
      amountRial: 10000,
      externalTransactionId: 'BANK-REF-PREV',
    });

    const response = await callback([
      ['State', 'CanceledByUser'],
      ['Status', '1'],
      ['RefNum', undefined],
    ]);

    expect(new URL(response.url).searchParams.get('status')).toBe('success');
    expect(cancelGatewayTopUp).not.toHaveBeenCalled();
    expect(reverseSepTransaction).not.toHaveBeenCalled();
    expect(updateAttempt).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ status: 'confirmed', refNum: 'BANK-REF-PREV' })
    );
  });

  test('user cancellation with RefNum present is treated as anomalous and moved to review', async () => {
    verifySepTransaction.mockResolvedValue({ success: false, resultCode: -2,
      resultDescription: 'Transaction not found' });
    const response = await callback([
      ['State', 'CanceledByUser'],
      ['Status', '1'],
      ['RefNum', 'SUSPICIOUS-REF'],
    ]);

    expect(new URL(response.url).searchParams.get('status')).toBe('financial_review');
    expect(cancelGatewayTopUp).not.toHaveBeenCalled();
    expect(updateAttempt).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ status: 'financial_review', refNum: 'SUSPICIOUS-REF', lastError: 'VERIFY_-2' })
    );
    expect(verifySepTransaction).toHaveBeenCalled();
  });

  test('negative verify result code moves attempt to review without reverse', async () => {
    verifySepTransaction.mockResolvedValue({
      success: false,
      resultCode: -2,
      resultDescription: 'Transaction not found',
    });

    const response = await callback();

    expect(new URL(response.url).searchParams.get('status')).toBe('financial_review');
    expect(deliverGatewayOutcome).toHaveBeenCalled();
    expect(updateAttempt).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ status: 'financial_review', lastError: 'VERIFY_-2' })
    );
    expect(reverseSepTransaction).not.toHaveBeenCalled();
    expect(confirmGatewayTopUp).not.toHaveBeenCalled();
  });

  test('bank resultCode 2 (already verified) marks confirmed when ByeMoney is confirmed', async () => {
    verifySepTransaction.mockResolvedValue({
      success: false,
      resultCode: 2,
      resultDescription: 'Duplicate verification',
    });
    getTopUpConfirmation.mockResolvedValue({
      status: 'Confirmed',
      amountRial: 10000,
      externalTransactionId: 'BANK-REF',
    });

    const response = await callback();

    expect(new URL(response.url).searchParams.get('status')).toBe('success');
    expect(updateAttempt).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ status: 'confirmed' })
    );
    expect(confirmGatewayTopUp).not.toHaveBeenCalled();
  });

  test('bank resultCode 2 moves to review when ByeMoney is NOT confirmed', async () => {
    verifySepTransaction.mockResolvedValue({
      success: false,
      resultCode: 2,
      resultDescription: 'Duplicate verification',
    });
    getTopUpConfirmation.mockResolvedValue({
      status: 'Pending',
      amountRial: 10000,
      externalTransactionId: null,
    });

    const response = await callback();

    expect(new URL(response.url).searchParams.get('status')).toBe('financial_review');
    expect(deliverGatewayOutcome).toHaveBeenCalled();
    expect(updateAttempt).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ status: 'financial_review', lastError: 'VERIFY_2' })
    );
    expect(confirmGatewayTopUp).not.toHaveBeenCalled();
  });

  test('amount mismatch from ByeMoney triggers automatic reverse', async () => {
    verifySepTransaction.mockResolvedValue({
      success: true,
      resultCode: 0,
      transactionDetail: { RefNum: 'BANK-REF', RRN: 'BANK-RRN', TerminalNumber: 'test-terminal', OrginalAmount: 10000, AffectiveAmount: 10000 },
    });
    deliverGatewayOutcome.mockResolvedValueOnce({ ok: false, accepted: true, status: 422,
      data: { code: 'TOPUP_AMOUNT_MISMATCH' } });
    reverseSepTransaction.mockResolvedValue({ success: true, resultCode: 0 });

    const response = await callback();

    expect(new URL(response.url).searchParams.get('status')).toBe('failed');
    expect(reverseSepTransaction).toHaveBeenCalledWith({ refNum: 'BANK-REF', terminalNumber: 'test-terminal' });
    expect(updateAttempt).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ status: 'reversed' })
    );
  });

  test('lost ByeMoney confirmation response is recovered on callback replay', async () => {
    verifySepTransaction.mockResolvedValue({
      success: true,
      resultCode: 0,
      transactionDetail: { RefNum: 'BANK-REF', RRN: 'BANK-RRN', TerminalNumber: 'test-terminal', OrginalAmount: 10000, AffectiveAmount: 10000 },
    });
    confirmGatewayTopUp.mockResolvedValue({
      ok: false,
      status: 500,
      data: { code: 'SERVICE_UNAVAILABLE' },
    });
    // ByeMoney actually received and confirmed it
    getTopUpConfirmation.mockResolvedValue({
      status: 'Confirmed',
      amountRial: 10000,
      externalTransactionId: 'BANK-REF',
    });

    const response = await callback();

    expect(new URL(response.url).searchParams.get('status')).toBe('success');
    expect(updateAttempt).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ status: 'confirmed' })
    );
  });

  test('LOG-003: callback with RefNum still verifies when claimAttempt returns false', async () => {
    claimAttempt.mockResolvedValue(false);
    verifySepTransaction.mockResolvedValue({
      success: true,
      resultCode: 0,
      transactionDetail: { RefNum: 'BANK-REF', RRN: 'BANK-RRN', TerminalNumber: 'test-terminal', OrginalAmount: 10000, AffectiveAmount: 10000 },
    });

    const response = await callback();

    expect(new URL(response.url).searchParams.get('status')).toBe('success');
    expect(verifySepTransaction).toHaveBeenCalledWith({ refNum: 'BANK-REF', terminalNumber: 'test-terminal' });
    expect(deliverGatewayOutcome).toHaveBeenCalled();
  });

  test.each([
    ['ManuallyRefunded', true, 'REVIEW_MANUAL_REFUND_NOT_SUPPORTED'],
    ['Unresolved', false, 'TOPUP_REQUIRES_REVIEW'],
  ])('verified payment after review closure (%s) does not credit or reverse', async (topUpStatus, hasManualRefund, errorCode) => {
    verifySepTransaction.mockResolvedValue({
      success: true,
      resultCode: 0,
      transactionDetail: { RefNum: 'BANK-REF', RRN: 'BANK-RRN', TerminalNumber: 'test-terminal', OrginalAmount: 10000, AffectiveAmount: 10000 },
    });
    getTopUpConfirmation.mockResolvedValue({
      status: topUpStatus,
      amountRial: 10000,
      externalTransactionId: null,
      hasManualRefund,
    });

    const response = await callback();

    expect(new URL(response.url).searchParams.get('status')).toBe('financial_review');
    expect(confirmGatewayTopUp).not.toHaveBeenCalled();
    expect(reverseSepTransaction).not.toHaveBeenCalled();
    expect(updateAttempt).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ status: 'financial_review', lastError: errorCode })
    );
  });
  test('bank resultCode -6 notifies ByeMoney and redirects with status financial_review', async () => {
    verifySepTransaction.mockResolvedValue({
      success: false,
      resultCode: -6,
      resultDescription: 'More than 30 minutes passed',
    });

    const response = await callback();

    expect(new URL(response.url).searchParams.get('status')).toBe('financial_review');
    expect(deliverGatewayOutcome).toHaveBeenCalledWith(expect.objectContaining({
      result: expect.objectContaining({
        kind: 'Unknown',
        bankResultCode: '-6',
      }),
    }));
    expect(updateAttempt).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ status: 'financial_review', lastError: 'VERIFY_-6' })
    );
    expect(reverseSepTransaction).not.toHaveBeenCalled();
    expect(confirmGatewayTopUp).not.toHaveBeenCalled();
  });

  test('delivery failure for negative verify code marks pending_sync and redirects with status pending_sync', async () => {
    verifySepTransaction.mockResolvedValue({
      success: false,
      resultCode: -6,
      resultDescription: 'More than 30 minutes passed',
    });
    deliverGatewayOutcome.mockRejectedValueOnce(new Error('ByeMoney connection error'));

    const response = await callback();

    expect(new URL(response.url).searchParams.get('status')).toBe('pending_sync');
    expect(updateAttempt).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ status: 'pending_sync', lastError: 'VERIFY_-6' })
    );
  });

  test('LOG-003: callback with RefNum outside token_issued on rejected TopUp verifies and safely reverses when no manual refund', async () => {
    findAttempt.mockResolvedValueOnce({
      documentId: 'attempt-doc',
      resNum: 'TR-12345678',
      topUpRequestId: 'topup-1',
      amountRial: 10000,
      status: 'failed',
    });
    verifySepTransaction.mockResolvedValue({
      success: true,
      resultCode: 0,
      transactionDetail: { RefNum: 'BANK-REF', RRN: 'BANK-RRN', TerminalNumber: 'test-terminal', OrginalAmount: 10000, AffectiveAmount: 10000 },
    });
    deliverGatewayOutcome
      .mockResolvedValueOnce({ ok: false, status: 409, data: { code: 'TOPUP_REQUIRES_REVIEW' }, accepted: true })
      .mockResolvedValueOnce({ ok: true, status: 200, data: {} });
    getTopUpConfirmation.mockResolvedValue({
      topUpRequestId: 'topup-1',
      status: 'Rejected',
      hasManualRefund: false,
    });
    reverseSepTransaction.mockResolvedValue({
      success: true,
      resultCode: 0,
      rawData: { TransactionDetail: { RRN: 'REV-RRN', OrginalAmount: 10000, AffectiveAmount: 10000 } },
    });

    const response = await callback();

    expect(new URL(response.url).searchParams.get('status')).toBe('failed');
    expect(verifySepTransaction).toHaveBeenCalledWith({ refNum: 'BANK-REF', terminalNumber: 'test-terminal' });
    expect(reverseSepTransaction).toHaveBeenCalledWith({ refNum: 'BANK-REF', terminalNumber: 'test-terminal' });
  });

  test('LOG-004: SEP verify resultCode 2 with matching snapshot records Verified and settles once', async () => {
    verifySepTransaction.mockResolvedValue({
      success: false,
      resultCode: 2,
      transactionDetail: { RefNum: 'BANK-REF', RRN: 'BANK-RRN', TerminalNumber: 'test-terminal', OrginalAmount: 10000, AffectiveAmount: 10000 },
    });

    const response = await callback();

    expect(new URL(response.url).searchParams.get('status')).toBe('success');
    expect(recordGatewayOutcome).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      stage: 'verify',
      kind: 'Verified',
      bankResultCode: '2',
      bankTransactionId: 'BANK-REF',
    }));
    expect(deliverGatewayOutcome).toHaveBeenCalled();
  });
});
