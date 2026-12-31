/** @jest-environment node */
import { getCourseCart, topUpCourseCart, purchaseCourseCart } from '@/lib/courseCartApi';
jest.mock('@/lib/courseCartApi', () => ({ getCourseCart: jest.fn(), topUpCourseCart: jest.fn(), purchaseCourseCart: jest.fn() }));

import { POST } from './route';
import { getServerSession } from 'next-auth';
import { requestSepToken, SEP_GATEWAY_ACTION_URL } from '@/lib/sepPayment';
import { getCourseCheckout } from '@/lib/courseCheckoutApi';
import { purchaseCourseWithByeMoney } from '@/lib/byeMoneyApi';
import { callByeMoneyCheckoutBatch, isBatchUuid } from '@/lib/checkoutBatchRoute';
jest.mock('@/lib/courseCheckoutApi', () => ({ getCourseCheckout: jest.fn() }));
jest.mock('@/lib/byeMoneyApi', () => ({ purchaseCourseWithByeMoney: jest.fn() }));
jest.mock('@/lib/checkoutBatchRoute', () => ({
  callByeMoneyCheckoutBatch: jest.fn(),
  isBatchUuid: (v) => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v.trim()),
}));
import {
  createGatewayTopUp,
  createAttempt,
  findAttempt,
  claimTokenIssue,
  completeTokenIssue,
  recordGatewayOutcome,
  deliverGatewayOutcome,
} from '@/lib/gatewayTopUp';

jest.mock('next-auth', () => ({
  getServerSession: jest.fn(),
}));

jest.mock('@/lib/auth', () => ({
  authOptions: {},
  paymentAuthOptions: { secret: 'payment-test' },
}));

jest.mock('next/server', () => ({
  NextResponse: {
    json: jest.fn((body, init) => ({
      status: init?.status || 200,
      json: async () => body,
      body,
    })),
  },
}));

jest.mock('@/lib/sepPayment', () => ({
  requestSepToken: jest.fn(),
  SEP_GATEWAY_ACTION_URL: 'https://sep.shaparak.ir/OnlinePG/OnlinePG',
}));

jest.mock('@/lib/gatewayTopUp', () => ({
  createGatewayTopUp: jest.fn(),
  createAttempt: jest.fn(),
  findAttempt: jest.fn(),
  claimTokenIssue: jest.fn(),
  completeTokenIssue: jest.fn(),
  recordGatewayOutcome: jest.fn(),
  deliverGatewayOutcome: jest.fn(),
}));

jest.mock('@/lib/api', () => ({
  STRAPI_API_URL: 'http://strapi.test',
}));

global.fetch = jest.fn();

describe('POST /api/payment/request - Noor Top-up & SEP Token Flow', () => {
  const mockUserSession = {
    user: {
      id: 'user-123',
      jwt: 'mock-jwt-token',
      phoneNumber: '09123456789',
    },
  };

  const mockTopUp = {
    topUpRequestId: 'topup-req-999',
    clientReferenceId: 'REF-TOPUP-12345',
    amountRial: 500000,
  };

  const mockCreatedAttempt = {
    documentId: 'attempt-doc-001',
    resNum: 'REF-TOPUP-12345',
    topUpRequestId: 'topup-req-999',
    amountRial: 500000,
    gateway: 'SEP',
    status: 'created',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    getServerSession.mockResolvedValue(mockUserSession);
    createGatewayTopUp.mockResolvedValue(mockTopUp);
    createAttempt.mockResolvedValue(mockCreatedAttempt);
    findAttempt.mockResolvedValue(null);
    claimTokenIssue.mockResolvedValue({
      claimed: true,
      leaseUntil: '2099-01-01T00:00:00.000Z',
      status: 'created',
      hadIssuedToken: false,
      attempt: mockCreatedAttempt,
    });
    completeTokenIssue.mockResolvedValue({
      updated: true,
      status: 'token_issued',
      attempt: { ...mockCreatedAttempt, status: 'token_issued' },
    });
    deliverGatewayOutcome.mockResolvedValue({ ok: true });
    recordGatewayOutcome.mockResolvedValue({ eventId: 'event-123' });
  });

  const createJsonRequest = (body) => ({
    headers: {
      get: (header) => (header === 'host' ? 'tarhelahi.ir' : null),
    },
    json: async () => body,
  });

  test('خرید آنلاین قیمت و کسری سرور را همراه دوره به درخواست شارژ وصل می‌کند', async () => {
    getCourseCheckout.mockResolvedValue({ externalCourseId: 'course-1', purchaseStatus: 'NotPurchased', priceInNoor: 150, shortfallInNoor: 30 });
    requestSepToken.mockResolvedValue({ success: true, token: 'bank-token' });
    const response = await POST(createJsonRequest({ paymentType: 'course_purchase', externalCourseId: 'course-1', amountNoor: 1, price: 1, pendingItems: [] }));
    expect(response.status).toBe(200);
    expect(createGatewayTopUp).toHaveBeenCalledWith(30, mockUserSession.user.jwt, [{ itemType: 1, externalId: 'course-1', priceNoorSnapshot: 150 }]);
    expect(requestSepToken).toHaveBeenCalledWith(expect.objectContaining({ amount: mockTopUp.amountRial }));
    expect(purchaseCourseWithByeMoney).not.toHaveBeenCalled();
  });

  test('اگر موجودی در این فاصله کافی شده باشد خرید بدون شارژ اضافه تکمیل می‌شود', async () => {
    getCourseCheckout.mockResolvedValue({ externalCourseId: 'course-1', purchaseStatus: 'NotPurchased', priceInNoor: 150, shortfallInNoor: 0 });
    purchaseCourseWithByeMoney.mockResolvedValue({ success: true, data: { transactionId: 'wallet-tx' } });
    const response = await POST(createJsonRequest({ paymentType: 'course_purchase', externalCourseId: 'course-1' }));
    expect((await response.json()).paidWithWallet).toBe(true);
    expect(createGatewayTopUp).not.toHaveBeenCalled();
    expect(requestSepToken).not.toHaveBeenCalled();
  });

  test('ثبت مالی قبلی به درخواست شارژ مجدد تبدیل نمی‌شود', async () => {
    getCourseCheckout.mockResolvedValue({ purchaseStatus: 'DeliveryPending' });
    const response = await POST(createJsonRequest({ paymentType: 'course_purchase', externalCourseId: 'course-1' }));
    expect(response.status).toBe(409);
    expect(createGatewayTopUp).not.toHaveBeenCalled();
  });

  test('boundary: when SEP token is received successfully but recording token_issued in Strapi fails, NO success response or usable token is returned', async () => {
    // 1. SEP token issuance succeeds
    requestSepToken.mockResolvedValue({
      success: true,
      token: 'sensitive-sep-token-abcdef',
      gatewayUrl: 'https://sep.shaparak.ir/OnlinePG/OnlinePG',
    });

    // 2. Strapi completeTokenIssue fails (e.g. database error / 500 in Strapi)
    completeTokenIssue.mockRejectedValue(new Error('Strapi database connection lost'));

    const req = createJsonRequest({
      paymentType: 'light_topup',
      amountNoor: 50,
    });

    const response = await POST(req);
    const data = await response.json();

    // Verify completeTokenIssue was invoked for token_issued with no browser timing fields
    expect(completeTokenIssue).toHaveBeenCalledTimes(1);
    expect(completeTokenIssue).toHaveBeenCalledWith(
      mockCreatedAttempt.resNum,
      '2099-01-01T00:00:00.000Z',
      'token_issued'
    );

    // Assert that the client NEVER receives a success response or usable token
    expect(response.status).toBe(500);
    expect(data.success).toBe(false);
    expect(data.token).toBeUndefined();
    expect(data.gatewayUrl).toBeUndefined();
    expect(data.message).toBe('ثبت وضعیت توکن پرداخت در سامانه با خطا مواجه شد.');
  });

  test('boundary: when completeTokenIssue returns null/invalid status, NO success response or usable token is returned', async () => {
    requestSepToken.mockResolvedValue({
      success: true,
      token: 'sensitive-sep-token-abcdef',
      gatewayUrl: 'https://sep.shaparak.ir/OnlinePG/OnlinePG',
    });

    // Strapi returns null data or non-updated status
    completeTokenIssue.mockResolvedValue(null);

    const req = createJsonRequest({
      paymentType: 'light_topup',
      amountNoor: 50,
    });

    const response = await POST(req);
    const data = await response.json();

    expect(response.status).toBe(500);
    expect(data.success).toBe(false);
    expect(data.token).toBeUndefined();
    expect(data.gatewayUrl).toBeUndefined();
  });

  test('happy path: Noor top-up creates attempt with status "created", requests SEP token, updates status to "token_issued", and returns token', async () => {
    requestSepToken.mockResolvedValue({
      success: true,
      token: 'valid-sep-token-12345',
      gatewayUrl: 'https://sep.shaparak.ir/OnlinePG/OnlinePG',
    });

    const mockUpdatedAttempt = {
      ...mockCreatedAttempt,
      status: 'token_issued',
    };
    completeTokenIssue.mockResolvedValue({ updated: true, status: 'token_issued', attempt: mockUpdatedAttempt });

    const req = createJsonRequest({
      paymentType: 'light_topup',
      amountNoor: 50,
    });

    const response = await POST(req);
    const data = await response.json();

    // Verify createAttempt is called with status: 'created' and no browser timing fields
    expect(createAttempt).toHaveBeenCalledTimes(1);
    expect(createAttempt).toHaveBeenCalledWith(mockTopUp);

    // Verify requestSepToken does not pass TokenExpiryInMin
    expect(requestSepToken).toHaveBeenCalledTimes(1);
    const sepParams = requestSepToken.mock.calls[0][0];
    expect(sepParams.amount).toBe(mockTopUp.amountRial);
    expect(sepParams.resNum).toBe(mockTopUp.clientReferenceId);
    expect(sepParams.TokenExpiryInMin).toBeUndefined();

    // Verify completeTokenIssue updates status to 'token_issued' without front-end timing fields
    expect(completeTokenIssue).toHaveBeenCalledTimes(1);
    expect(completeTokenIssue).toHaveBeenCalledWith(
      mockCreatedAttempt.resNum,
      '2099-01-01T00:00:00.000Z',
      'token_issued'
    );

    // Verify client receives success response with token
    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.token).toBe('valid-sep-token-12345');
    expect(data.gatewayUrl).toBe('https://sep.shaparak.ir/OnlinePG/OnlinePG');
    expect(data.resNum).toBe(mockTopUp.clientReferenceId);
    expect(data.amount).toBe(mockTopUp.amountRial);
  });

  test('front-end ignores browser-injected tokenIssuedAtUtc or tokenExpiresAtUtc', async () => {
    requestSepToken.mockResolvedValue({
      success: true,
      token: 'valid-sep-token-12345',
      gatewayUrl: 'https://sep.shaparak.ir/OnlinePG/OnlinePG',
    });
    completeTokenIssue.mockResolvedValue({ updated: true, status: 'token_issued', attempt: { ...mockCreatedAttempt, status: 'token_issued' } });

    // Client attempts to inject forged timestamps
    const req = createJsonRequest({
      paymentType: 'light_topup',
      amountNoor: 50,
      tokenIssuedAtUtc: '2026-10-04T00:00:00Z',
      tokenExpiresAtUtc: '2026-10-04T05:00:00Z',
    });

    await POST(req);

    // Check createAttempt call
    expect(createGatewayTopUp).toHaveBeenCalledWith(50, mockUserSession.user.jwt);

    // Check completeTokenIssue call has no forged timestamps
    expect(completeTokenIssue).toHaveBeenCalledWith(
      mockCreatedAttempt.resNum,
      '2099-01-01T00:00:00.000Z',
      'token_issued'
    );
  });

  test('ambiguous SEP token timeout never records or delivers Unpaid', async () => {
    findAttempt.mockResolvedValue(mockCreatedAttempt);
    requestSepToken.mockResolvedValue({ success: false, errorCode: 'TIMEOUT_ERROR' });
    const response = await POST(createJsonRequest({ paymentType: 'light_topup', amountNoor: 50 }));
    expect(response.status).toBe(502);
    expect(recordGatewayOutcome).not.toHaveBeenCalled();
    expect(deliverGatewayOutcome).not.toHaveBeenCalled();
    expect(completeTokenIssue).toHaveBeenCalledWith(mockCreatedAttempt.resNum, '2099-01-01T00:00:00.000Z', 'release');
  });


  test('retry of the same ambiguous reference never sends a second SEP request or Unpaid', async () => {
    findAttempt.mockResolvedValue(mockCreatedAttempt);
    claimTokenIssue.mockResolvedValueOnce({ claimed: true, leaseUntil: '2099-01-01T00:00:00.000Z', attempt: mockCreatedAttempt })
      .mockResolvedValueOnce({ claimed: false, reason: 'already_in_progress' });
    requestSepToken.mockResolvedValueOnce({ success: false, errorCode: 'TIMEOUT_ERROR' });
    const pay = () => POST(createJsonRequest({ paymentType: 'light_topup', amountNoor: 50 }));
    expect((await pay()).status).toBe(502);
    expect((await pay()).status).toBe(409);
    expect(requestSepToken).toHaveBeenCalledTimes(1);
    expect(recordGatewayOutcome).not.toHaveBeenCalled();
    expect(deliverGatewayOutcome).not.toHaveBeenCalled();
  });

  test('definitive SEP rejection cannot publish Unpaid after losing the token lease', async () => {
    findAttempt.mockResolvedValue(mockCreatedAttempt);
    requestSepToken.mockResolvedValue({ success: false, definitiveRejection: true, errorCode: '8' });
    completeTokenIssue.mockResolvedValue({ updated: false, conflict: true, status: 'verifying' });
    const response = await POST(createJsonRequest({ paymentType: 'light_topup', amountNoor: 50 }));
    expect(response.status).toBe(409);
    expect(recordGatewayOutcome).not.toHaveBeenCalled();
    expect(deliverGatewayOutcome).not.toHaveBeenCalled();
  });

  test('failure in SEP token request records outcome and marks attempt failed or pending_sync', async () => {
    findAttempt.mockResolvedValue(mockCreatedAttempt);
    completeTokenIssue.mockResolvedValue({ updated: true, status: 'pending_sync' });
    requestSepToken.mockResolvedValue({
      success: false,
      definitiveRejection: true,
      errorCode: '-1',
      errorDesc: 'خطا در برقراری ارتباط با بانک',
    });

    const req = createJsonRequest({
      paymentType: 'light_topup',
      amountNoor: 50,
    });

    const response = await POST(req);
    const data = await response.json();

    expect(recordGatewayOutcome).toHaveBeenCalledWith(
      mockCreatedAttempt,
      expect.objectContaining({
        stage: 'callback',
        kind: 'Unpaid',
        bankResultCode: '-1',
      })
    );
    expect(deliverGatewayOutcome).toHaveBeenCalled();
    expect(completeTokenIssue).toHaveBeenCalledWith(
      mockCreatedAttempt.resNum,
      '2099-01-01T00:00:00.000Z',
      'pending_sync',
      { lastError: '-1' }
    );

    expect(response.status).toBe(502);
    expect(data.success).toBe(false);
    expect(data.token).toBeUndefined();
  });

  test('پرداخت تازه با orderId استرپی رد می‌شود (۴۱۰) و نه سفارش خوانده می‌شود نه توکن صادر می‌شود', async () => {
    const response = await POST(createJsonRequest({ orderId: 'order-doc-xyz' }));
    const data = await response.json();

    expect(response.status).toBe(410);
    expect(data.success).toBe(false);
    expect(data.token).toBeUndefined();
    expect(global.fetch).not.toHaveBeenCalled();
    expect(requestSepToken).not.toHaveBeenCalled();
    expect(createAttempt).not.toHaveBeenCalled();
    expect(createGatewayTopUp).not.toHaveBeenCalled();
  });

  test('unauthenticated request is rejected with 401', async () => {
    getServerSession.mockResolvedValue(null);

    const req = createJsonRequest({
      paymentType: 'light_topup',
      amountNoor: 50,
    });

    const response = await POST(req);
    const data = await response.json();

    expect(response.status).toBe(401);
    expect(data.success).toBe(false);
    expect(createAttempt).not.toHaveBeenCalled();
  });

  test('invalid amountNoor is rejected with 400', async () => {
    const req = createJsonRequest({
      paymentType: 'light_topup',
      amountNoor: -10,
    });

    const response = await POST(req);
    const data = await response.json();

    expect(response.status).toBe(400);
    expect(data.success).toBe(false);
    expect(createAttempt).not.toHaveBeenCalled();
  });
});

describe('پرداخت سبد چند دوره', () => {
  const cartId = '8e169023-0b44-43fa-80cf-118bfe78fb01';
  const request = () => ({ headers: { get: () => 'localhost' }, json: async () => ({ paymentType: 'course_cart', cartId, amountNoor: 1 }) });
  beforeEach(() => { jest.clearAllMocks(); getServerSession.mockResolvedValue({ user: { id: 7, jwt: 'jwt' } }); });
  test('کسری و شارژ از قرارداد سبد می‌آیند و مبلغ مرورگر استفاده نمی‌شود', async () => {
    getCourseCart.mockResolvedValue({ status: 'Ready', shortfallInNoor: 189 });
    topUpCourseCart.mockResolvedValue({ topUpRequestId: 'topup-cart', clientReferenceId: 'ref-cart', amountRial: 18900 });
    createAttempt.mockResolvedValue({ status: 'created', resNum: 'ref-cart', topUpRequestId: 'topup-cart', amountRial: 18900 });
    findAttempt.mockResolvedValue(null);
    claimTokenIssue.mockResolvedValue({
      claimed: true,
      leaseUntil: '2099-01-01T00:00:00.000Z',
      status: 'created',
      hadIssuedToken: false,
      attempt: { status: 'created', resNum: 'ref-cart' },
    });
    completeTokenIssue.mockResolvedValue({ updated: true, status: 'token_issued', attempt: { status: 'token_issued', resNum: 'ref-cart' } });
    requestSepToken.mockResolvedValue({ success: true, token: 'token' });
    const result = await POST(request());
    expect(result.status).toBe(200);
    expect((await result.json()).topUpRequestId).toBe('topup-cart');
    expect(topUpCourseCart).toHaveBeenCalledWith(cartId, 'jwt');
    expect(createGatewayTopUp).not.toHaveBeenCalled();
    expect(purchaseCourseCart).not.toHaveBeenCalled();
    expect(requestSepToken).toHaveBeenCalledWith(expect.objectContaining({ amount: 18900 }));
  });
  test('سبد رایگان بدون شارژ و درگاه خریداری می‌شود', async () => {
    getCourseCart.mockResolvedValue({ status: 'Ready', shortfallInNoor: 0, priceInNoor: 0 });
    purchaseCourseCart.mockResolvedValue({ status: 'Paid', cartId, courses: [] });
    const result = await POST(request());
    expect((await result.json()).paidWithWallet).toBe(true);
    expect(purchaseCourseCart).toHaveBeenCalledWith(cartId, 'jwt');
    expect(requestSepToken).not.toHaveBeenCalled();
  });
  test('نسخه و مبلغ قبلاً تأییدشده به جای مبلغ GET تازه به شارژ منتقل می‌شود', async () => {
    const quote = { expectedReservationId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', expectedTotalInNoor: 100 };
    getCourseCart.mockResolvedValue({ status: 'Ready', shortfallInNoor: 50, priceInNoor: 200, reservationId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' });
    topUpCourseCart.mockRejectedValue(Object.assign(new Error('stale'), { code: 'CART_STALE_QUOTE', status: 409 }));
    const result = await POST({ ...request(), json: async () => ({ paymentType: 'course_cart', cartId, ...quote }) });
    expect(result.status).toBe(409);
    expect(await result.json()).toMatchObject({ code: 'CART_STALE_QUOTE' });
    expect(topUpCourseCart).toHaveBeenCalledWith(cartId, 'jwt', quote);
    expect(requestSepToken).not.toHaveBeenCalled();
  });
});

test('سبد در انتظار شارژ توکن تازه برای پرداخت مجدد صادر می‌کند', async () => {
    jest.clearAllMocks();
    getServerSession.mockResolvedValue({ user: { id: 7, jwt: 'jwt' } });
    getCourseCart.mockResolvedValue({ cartId: '8e169023-0b44-43fa-80cf-118bfe78fb01', status: 'AwaitingTopUp', shortfallInNoor: 100 });
    topUpCourseCart.mockResolvedValue({ topUpRequestId: 'topup-cart', clientReferenceId: 'ref-cart', amountRial: 100000 });
    findAttempt.mockResolvedValue({ status: 'created', resNum: 'ref-cart', topUpRequestId: 'topup-cart', amountRial: 100000 });
    claimTokenIssue.mockResolvedValue({
      claimed: true,
      leaseUntil: '2099-01-01T00:00:00.000Z',
      status: 'created',
      hadIssuedToken: false,
      attempt: { status: 'created', resNum: 'ref-cart' },
    });
    completeTokenIssue.mockResolvedValue({ updated: true, status: 'token_issued', attempt: { status: 'token_issued', resNum: 'ref-cart' } });
    requestSepToken.mockResolvedValue({ success: true, token: 'new-token' });
    const result = await POST({ headers: { get: () => 'localhost' }, json: async () => ({ paymentType: 'course_cart', cartId: '8e169023-0b44-43fa-80cf-118bfe78fb01' }) });
    expect(result.status).toBe(200);
    const data = await result.json();
    expect(data.success).toBe(true);
    expect(data.token).toBe('new-token');
    expect(topUpCourseCart).toHaveBeenCalledWith('8e169023-0b44-43fa-80cf-118bfe78fb01', 'jwt');
    expect(requestSepToken).toHaveBeenCalledWith(expect.objectContaining({ amount: 100000 }));
});

describe('آدرس بازگشت درگاه', () => {
  const env = process.env;
  const req = { headers: { get: (h) => (h === 'host' ? 'evil.example' : null) }, json: async () => ({ paymentType: 'light_topup', amountNoor: 50 }) };
  beforeEach(() => {
    jest.clearAllMocks();
    getServerSession.mockResolvedValue({ user: { id: 'u', jwt: 'j' } });
    createGatewayTopUp.mockResolvedValue({ clientReferenceId: 'R1', topUpRequestId: 'tu-r1', amountRial: 1000 });
    createAttempt.mockResolvedValue({ resNum: 'R1', status: 'created', topUpRequestId: 'tu-r1', amountRial: 1000 });
    findAttempt.mockResolvedValue(null);
    claimTokenIssue.mockResolvedValue({
      claimed: true,
      leaseUntil: '2099-01-01T00:00:00.000Z',
      status: 'created',
      hadIssuedToken: false,
      attempt: { resNum: 'R1', status: 'created' },
    });
    completeTokenIssue.mockResolvedValue({ updated: true, status: 'token_issued', attempt: { resNum: 'R1', status: 'token_issued' } });
    requestSepToken.mockResolvedValue({ success: true, token: 't' });
  });
  afterEach(() => { process.env = env; });
  const withEnv = (vars) => { process.env = { ...env, ...vars }; };

  test('متغیر تنظیم‌شده بدون توجه به هدر میزبان استفاده می‌شود', async () => {
    withEnv({ NODE_ENV: 'production', SEP_REDIRECT_URL: 'https://tarhelahi.ir/api/payment/verify' });
    expect((await POST(req)).status).toBe(200);
    expect(requestSepToken.mock.calls[0][0].redirectUrl).toBe('https://tarhelahi.ir/api/payment/verify');
  });

  test.each([undefined, 'https://yourdomain.com/api/payment/verify'])('در پروداکشن نبود یا نمونه‌بودن متغیر (%s) خطا می‌دهد و اثر جانبی ندارد', async (value) => {
    withEnv({ NODE_ENV: 'production' });
    if (value) process.env.SEP_REDIRECT_URL = value; else delete process.env.SEP_REDIRECT_URL;
    expect((await POST(req)).status).toBe(500);
    expect(createGatewayTopUp).not.toHaveBeenCalled();
    expect(requestSepToken).not.toHaveBeenCalled();
  });

  test('در توسعه نبود متغیر به هدر میزبان برمی‌گردد', async () => {
    withEnv({ NODE_ENV: 'development' });
    delete process.env.SEP_REDIRECT_URL;
    expect((await POST(req)).status).toBe(200);
    expect(requestSepToken.mock.calls[0][0].redirectUrl).toBe('https://evil.example/api/payment/verify');
  });

  test('LOG-002: در شکست دریافت توکن، اگر ResNum از قبل توکن صادرشده دارد Unpaid ارسال نمی‌شود', async () => {
    claimTokenIssue.mockResolvedValueOnce({
      claimed: true,
      leaseUntil: '2099-01-01T00:00:00.000Z',
      status: 'token_issued',
      hadIssuedToken: true,
      attempt: { resNum: 'R1', status: 'token_issued', topUpRequestId: 'tu-r1', amountRial: 1000 },
    });
    completeTokenIssue.mockResolvedValueOnce({ updated: true, released: true });
    requestSepToken.mockResolvedValueOnce({ success: false, errorCode: 'SEP_TIMEOUT', errorDesc: 'خطای درگاه' });

    const response = await POST(req);

    expect(response.status).toBe(502);
    expect(recordGatewayOutcome).not.toHaveBeenCalled();
    expect(deliverGatewayOutcome).not.toHaveBeenCalled();
    expect(completeTokenIssue).toHaveBeenCalledWith('R1', '2099-01-01T00:00:00.000Z', 'release');
  });

  test('HOTFIX-GATEWAY-FIX-2: در درخواست موازی، فقط برنده claim با SEP تماس می‌گیرد', async () => {
    claimTokenIssue
      .mockResolvedValueOnce({
        claimed: true,
        leaseUntil: '2099-01-01T00:00:00.000Z',
        status: 'created',
        hadIssuedToken: false,
        attempt: { resNum: 'R1', status: 'created', topUpRequestId: 'tu-r1', amountRial: 1000 },
      })
      .mockResolvedValueOnce({
        claimed: false,
        reason: 'in_flight',
        status: 'created',
      });
    requestSepToken.mockResolvedValueOnce({ success: true, token: 'winner-token' });

    const [r1, r2] = await Promise.all([POST(req), POST(req)]);
    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([200, 409]);
    expect(requestSepToken).toHaveBeenCalledTimes(1);
    const loserData = await (r1.status === 409 ? r1 : r2).json();
    expect(loserData.code).toBe('PAYMENT_ALREADY_IN_PROGRESS');
    expect(loserData.token).toBeUndefined();
  });

  test('HOTFIX-GATEWAY-FIX-2: اگر بازخوانی پس از شکست SEP خطا بدهد، به داده قبلی تکیه نمی‌شود و Unpaid ثبت نمی‌شود', async () => {
    findAttempt
      .mockResolvedValueOnce({ resNum: 'R1', status: 'created', topUpRequestId: 'tu-r1', amountRial: 1000 })
      .mockRejectedValueOnce(new Error('Strapi unreachable'));
    requestSepToken.mockResolvedValueOnce({ success: false, definitiveRejection: true, errorCode: 'SEP_ERR', errorDesc: 'خطای درگاه' });
    completeTokenIssue.mockResolvedValueOnce({ updated: true, released: true });

    const response = await POST(req);
    expect(response.status).toBe(502);
    expect(recordGatewayOutcome).not.toHaveBeenCalled();
    expect(deliverGatewayOutcome).not.toHaveBeenCalled();
    expect(completeTokenIssue).toHaveBeenCalledWith('R1', '2099-01-01T00:00:00.000Z', 'release');
  });

  test('HOTFIX-GATEWAY-C: اگر تلاش قبلاً در وضعیت verifying یا confirmed باشد، توکن جدید صادر نمی‌شود', async () => {
    claimTokenIssue.mockResolvedValueOnce({
      claimed: false,
      reason: 'already_in_progress',
      status: 'verifying',
      attempt: { resNum: 'R1', status: 'verifying', topUpRequestId: 'tu-r1', amountRial: 1000 },
    });

    const response = await POST(req);
    const data = await response.json();

    expect(response.status).toBe(409);
    expect(data.code).toBe('PAYMENT_ALREADY_IN_PROGRESS');
    expect(requestSepToken).not.toHaveBeenCalled();
    expect(completeTokenIssue).not.toHaveBeenCalled();
  });

  test('HOTFIX-GATEWAY-C: اگر callback هم‌زمان با صدور توکن وضعیت را به confirmed تغییر دهد، وضعیت بازنویسی نمی‌شود', async () => {
    requestSepToken.mockResolvedValueOnce({ success: true, token: 'late-token' });
    completeTokenIssue.mockResolvedValueOnce({
      updated: false,
      conflict: true,
      reason: 'stale_lease_or_status',
      status: 'confirmed',
    });

    const response = await POST(req);
    const data = await response.json();

    expect(response.status).toBe(409);
    expect(data.code).toBe('PAYMENT_ALREADY_IN_PROGRESS');
    expect(data.token).toBeUndefined();
    expect(recordGatewayOutcome).not.toHaveBeenCalled();
  });
});

describe('پرداخت خرید چندمبدأیی (I17 multi_origin_checkout)', () => {
  const batchId = '11111111-1111-4111-8111-111111111111';
  const quoteVersion = '22222222-2222-4222-8222-222222222222';
  const makeReq = (body) => ({ headers: { get: () => 'localhost' }, json: async () => body });

  beforeEach(() => {
    jest.clearAllMocks();
    getServerSession.mockResolvedValue({ user: { id: 7, jwt: 'jwt-mo', phoneNumber: '09120000000' } });
  });

  test('بدون ایجاد شارژ عمومی، مستقیم با ByeMoney پرداخت از کیف پول را برمی‌گرداند', async () => {
    callByeMoneyCheckoutBatch.mockResolvedValue({
      ok: true,
      status: 200,
      data: { batch: { batchId, status: 'Paid', syncStatus: 'CommitPending', orders: [] }, topUp: null },
    });

    const response = await POST(makeReq({ paymentType: 'multi_origin_checkout', batchId, quoteVersion, amountNoor: 999 }));
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data).toEqual({
      success: true,
      batch: { batchId, status: 'Paid', syncStatus: 'CommitPending', orders: [] },
      gateway: null,
    });
    expect(callByeMoneyCheckoutBatch).toHaveBeenCalledWith({
      jwt: 'jwt-mo',
      method: 'POST',
      path: `/${batchId}/pay`,
      body: { quoteVersion },
    });
    expect(createGatewayTopUp).not.toHaveBeenCalled();
    expect(requestSepToken).not.toHaveBeenCalled();
  });

  test('در پاسخ 202 هیچ توکن درگاهی ساخته نمی‌شود', async () => {
    callByeMoneyCheckoutBatch.mockResolvedValue({
      ok: true,
      status: 202,
      data: { batch: { batchId, status: 'Finalizing' }, topUp: null },
    });

    const response = await POST(makeReq({ paymentType: 'multi_origin_checkout', batchId, quoteVersion }));
    const data = await response.json();

    expect(response.status).toBe(202);
    expect(data.gateway).toBeNull();
    expect(requestSepToken).not.toHaveBeenCalled();
  });

  test('در کسری کیف پول مبلغ ریالی و resNum منحصراً از پاسخ ByeMoney گرفته می‌شود', async () => {
    callByeMoneyCheckoutBatch.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        batch: { batchId, status: 'AwaitingTopUp' },
        topUp: { topUpRequestId: 'tu-1', clientReferenceId: 'TR-BATCH-1', amountRial: 750000 },
      },
    });
    findAttempt.mockResolvedValue(null);
    createAttempt.mockResolvedValue({ resNum: 'TR-BATCH-1', status: 'created', topUpRequestId: 'tu-1', amountRial: 750000 });
    claimTokenIssue.mockResolvedValue({
      claimed: true,
      leaseUntil: '2099-01-01T00:00:00.000Z',
      status: 'created',
      hadIssuedToken: false,
      attempt: { resNum: 'TR-BATCH-1', status: 'created', topUpRequestId: 'tu-1', amountRial: 750000 },
    });
    completeTokenIssue.mockResolvedValue({ updated: true, status: 'token_issued', attempt: { resNum: 'TR-BATCH-1', status: 'token_issued' } });
    requestSepToken.mockResolvedValue({ success: true, token: 'sep-batch-tok' });

    const response = await POST(makeReq({ paymentType: 'multi_origin_checkout', batchId, quoteVersion, amountNoor: 1 }));
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(createGatewayTopUp).not.toHaveBeenCalled();
    expect(createAttempt).toHaveBeenCalledWith({
      topUpRequestId: 'tu-1',
      clientReferenceId: 'TR-BATCH-1',
      amountRial: 750000,
    });
    expect(requestSepToken).toHaveBeenCalledWith(expect.objectContaining({
      amount: 750000,
      resNum: 'TR-BATCH-1',
    }));
    expect(data.gateway).toEqual({
      token: 'sep-batch-tok',
      gatewayUrl: SEP_GATEWAY_ACTION_URL,
      resNum: 'TR-BATCH-1',
      amount: 750000,
    });
  });

  test.each([99999999, 100000000, 119317300])('large amount %i: lost insert response recovers the matching attempt', async amountRial => {
    const topUp = { topUpRequestId: 'tu-large', clientReferenceId: 'ref-large', amountRial };
    const attempt = { resNum: topUp.clientReferenceId, topUpRequestId: topUp.topUpRequestId, amountRial: String(amountRial), status: 'created' };
    callByeMoneyCheckoutBatch.mockResolvedValue({ ok: true, status: 200, data: { batch: { batchId, status: 'AwaitingTopUp' }, topUp } });
    findAttempt.mockResolvedValueOnce(null).mockResolvedValueOnce(attempt);
    createAttempt.mockRejectedValueOnce(Object.assign(new Error('insert response lost'), { status: 500 }));
    claimTokenIssue.mockResolvedValue({ claimed: true, leaseUntil: '2099-01-01T00:00:00Z', attempt });
    completeTokenIssue.mockResolvedValue({ updated: true, status: 'token_issued', attempt });
    requestSepToken.mockResolvedValue({ success: true, token: 'test-token' });
    const response = await POST(makeReq({ paymentType: 'multi_origin_checkout', batchId, quoteVersion }));
    expect(response.status).toBe(200);
    expect(findAttempt).toHaveBeenCalledTimes(2);
    expect(requestSepToken).toHaveBeenCalledWith(expect.objectContaining({ amount: amountRial, resNum: 'ref-large' }));
  });

  test('incomplete successful insert response is read back before claiming', async () => {
    const topUp = { topUpRequestId: 'tu-large', clientReferenceId: 'ref-large', amountRial: 119317300 };
    const attempt = { resNum: topUp.clientReferenceId, topUpRequestId: topUp.topUpRequestId, amountRial: topUp.amountRial, status: 'created' };
    callByeMoneyCheckoutBatch.mockResolvedValue({ ok: true, status: 200, data: { batch: { batchId, status: 'AwaitingTopUp' }, topUp } });
    findAttempt.mockResolvedValueOnce(null).mockResolvedValueOnce(attempt);
    createAttempt.mockResolvedValueOnce(undefined);
    claimTokenIssue.mockResolvedValue({ claimed: true, leaseUntil: '2099-01-01T00:00:00Z', attempt });
    completeTokenIssue.mockResolvedValue({ updated: true, status: 'token_issued', attempt });
    requestSepToken.mockResolvedValue({ success: true, token: 'test-token' });
    expect((await POST(makeReq({ paymentType: 'multi_origin_checkout', batchId, quoteVersion }))).status).toBe(200);
    expect(findAttempt).toHaveBeenCalledTimes(2);
  });

  test('failed insert and failed read remain ambiguous', async () => {
    const topUp = { topUpRequestId: 'tu-large', clientReferenceId: 'ref-large', amountRial: 119317300 };
    callByeMoneyCheckoutBatch.mockResolvedValue({ ok: true, status: 200, data: { batch: { batchId, status: 'AwaitingTopUp' }, topUp } });
    findAttempt.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error('read unavailable'));
    createAttempt.mockRejectedValueOnce(new Error('insert failed'));
    const response = await POST(makeReq({ paymentType: 'multi_origin_checkout', batchId, quoteVersion }));
    expect(response.status).toBe(500);
    expect(response.body.code).not.toBe('PAYMENT_ATTEMPT_NOT_READY');
    expect(claimTokenIssue).not.toHaveBeenCalled();
    expect(requestSepToken).not.toHaveBeenCalled();
  });

  test.each([null, { resNum: 'ref-large', topUpRequestId: 'tu-large', amountRial: 1 }, { resNum: 'ref-large', topUpRequestId: 'other', amountRial: 119317300 }])('failed insert without matched attempt never claims or calls SEP (%j)', async recovered => {
    const topUp = { topUpRequestId: 'tu-large', clientReferenceId: 'ref-large', amountRial: 119317300 };
    callByeMoneyCheckoutBatch.mockResolvedValue({ ok: true, status: 200, data: { batch: { batchId, status: 'AwaitingTopUp' }, topUp } });
    findAttempt.mockResolvedValueOnce(null).mockResolvedValueOnce(recovered);
    createAttempt.mockRejectedValueOnce(Object.assign(new Error('insert failed'), { status: 500 }));
    const response = await POST(makeReq({ paymentType: 'multi_origin_checkout', batchId, quoteVersion }));
    expect(response.status).toBe(recovered ? 409 : 503);
    expect(response.body.code).toBe(recovered ? 'PAYMENT_ATTEMPT_MISMATCH' : 'PAYMENT_ATTEMPT_NOT_READY');
    expect(claimTokenIssue).not.toHaveBeenCalled();
    expect(requestSepToken).not.toHaveBeenCalled();
    expect(recordGatewayOutcome).not.toHaveBeenCalled();
  });

  test('درخواست با quoteVersion نامعتبر با 400 رد می‌شود', async () => {
    const response = await POST(makeReq({ paymentType: 'multi_origin_checkout', batchId, quoteVersion: 'bad' }));
    expect(response.status).toBe(400);
    expect(callByeMoneyCheckoutBatch).not.toHaveBeenCalled();
  });



});
