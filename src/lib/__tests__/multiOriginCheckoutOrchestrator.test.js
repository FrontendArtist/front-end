jest.mock('@/lib/checkoutBatchApi', () => ({
    clearStoredBatchId: jest.fn(),
    createCheckoutBatch: jest.fn(),
    getCheckoutBatch: jest.fn(),
    getPendingBatchPayment: jest.fn(),
    setPendingBatchPayment: jest.fn(),
    getOrCreateBatchId: jest.fn(),
    replaceStoredBatchId: jest.fn(),
    sameBatchQuote: jest.fn(),
    TERMINAL_BATCH_STATUSES: new Set(['Paid', 'Cancelled', 'Failed', 'Expired', 'Review']),
}));

jest.mock('@/lib/client/paymentConnection', () => ({
    ensurePaymentConnection: jest.fn().mockResolvedValue(true),
}));

jest.mock('@/lib/client/profileClientApi', () => ({
    invalidateProfileCache: jest.fn(),
}));

jest.mock('@/store/useLightStore', () => ({
    triggerLightUpdate: jest.fn(),
}));

jest.mock('@/store/useOrdersStore', () => ({
    useOrdersStore: { getState: () => ({ invalidateOrders: jest.fn() }) },
}));

import {
    clearStoredBatchId,
    createCheckoutBatch,
    getCheckoutBatch,
    getPendingBatchPayment,
    setPendingBatchPayment,
    getOrCreateBatchId,
    replaceStoredBatchId,
    sameBatchQuote,
} from '@/lib/checkoutBatchApi';
import { ensurePaymentConnection } from '@/lib/client/paymentConnection';
import { useCartStore } from '@/store/useCartStore';
import { payCheckoutBatch, startMultiOriginCheckout } from '../multiOriginCheckoutOrchestrator';

const BATCH_ID = '11111111-1111-4111-8111-111111111111';
const QUOTE_VERSION = '22222222-2222-4222-8222-222222222222';

const sampleQuote = {
    couponCode: 'SAVE10',
    addressVersion: 'addr-v1',
    groups: [
        {
            groupKey: 'origin:tabriz',
            shippingOriginId: 'tabriz',
            items: [{ type: 'product', externalId: 'p1', quantity: 1, basePriceInNoor: 100, itemDiscountInNoor: 0, couponDiscountInNoor: 10, priceInNoor: 90 }],
            totals: { originalTotalInNoor: 100, itemDiscountInNoor: 0, couponDiscountInNoor: 10, shippingAmountInNoor: 15, priceInNoor: 105 },
        },
        {
            groupKey: 'origin:ramsar',
            shippingOriginId: 'ramsar',
            items: [{ type: 'product', externalId: 'p2', quantity: 1, basePriceInNoor: 200, itemDiscountInNoor: 0, couponDiscountInNoor: 0, priceInNoor: 200 }],
            totals: { originalTotalInNoor: 200, itemDiscountInNoor: 0, couponDiscountInNoor: 0, shippingAmountInNoor: 20, priceInNoor: 220 },
        },
    ],
    totals: { originalTotalInNoor: 300, itemDiscountInNoor: 0, couponDiscountInNoor: 10, shippingAmountInNoor: 35, priceInNoor: 325 },
};

describe('multiOriginCheckoutOrchestrator (I17)', () => {
    const originalFetch = global.fetch;

    beforeEach(() => {
        jest.resetAllMocks();
        ensurePaymentConnection.mockResolvedValue(true);
        global.fetch = jest.fn();
        let pending = null;
        getPendingBatchPayment.mockImplementation(() => pending);
        setPendingBatchPayment.mockImplementation((_userId, id) => { pending = id; });
        getOrCreateBatchId.mockReturnValue(BATCH_ID);
        replaceStoredBatchId.mockReturnValue('99999999-9999-4999-8999-999999999999');
        sameBatchQuote.mockReturnValue(true);
        useCartStore.setState({
            items: [
                { id: 'p1', documentId: 'p1', type: 'product', quantity: 1, price: 100 },
                { id: 'p2', documentId: 'p2', type: 'product', quantity: 1, price: 200 },
            ],
            appliedCoupon: { code: 'SAVE10', discountAmount: 10 },
        });
    });

    afterEach(() => {
        global.fetch = originalFetch;
    });

    it('does not mark an ambiguous payment or redirect if VPN blocks before the request', async () => {
        const readyBatch = { batchId: BATCH_ID, status: 'Ready', quoteVersion: QUOTE_VERSION, quote: sampleQuote };
        const router = { push: jest.fn() };
        const params = { userId: 7, items: [{ type: 'product', externalId: 'p1', quantity: 1 }], previewQuote: sampleQuote, readyBatch, router, payOnline: true };
        ensurePaymentConnection.mockRejectedValueOnce(Object.assign(new Error('blocked'), { code: 'PAYMENT_CONNECTION_BLOCKED' }));
        await expect(startMultiOriginCheckout(params)).rejects.toMatchObject({ code: 'PAYMENT_CONNECTION_BLOCKED' });
        expect(setPendingBatchPayment).not.toHaveBeenCalledWith(7, BATCH_ID);
        expect(getCheckoutBatch).not.toHaveBeenCalled();
        expect(global.fetch).not.toHaveBeenCalled();
        expect(router.push).not.toHaveBeenCalled();
        global.fetch.mockResolvedValue({ ok: true, status: 200, json: async () => ({ success: true, batch: { ...readyBatch, status: 'Paid' } }) });
        await startMultiOriginCheckout(params);
        expect(ensurePaymentConnection).toHaveBeenCalledTimes(2);
        expect(global.fetch).toHaveBeenCalledTimes(1);
        expect(setPendingBatchPayment).toHaveBeenCalledWith(7, BATCH_ID);
    });

    it('checks VPN before replacing an existing reservation', async () => {
        ensurePaymentConnection.mockRejectedValueOnce(Object.assign(new Error('blocked'), { code: 'PAYMENT_CONNECTION_BLOCKED' }));
        await expect(startMultiOriginCheckout({ userId: 7, items: [{ type: 'product', externalId: 'p1', quantity: 1 }], replaceTarget: { id: BATCH_ID }, router: { push: jest.fn() }, payOnline: true })).rejects.toMatchObject({ code: 'PAYMENT_CONNECTION_BLOCKED' });
        expect(createCheckoutBatch).not.toHaveBeenCalled();
        expect(replaceStoredBatchId).not.toHaveBeenCalled();
    });

    it('keeps pre-gateway attempt failure in the cart despite HTTP 503', async () => {
        const readyBatch = { batchId: BATCH_ID, status: 'Ready', quoteVersion: QUOTE_VERSION, quote: sampleQuote };
        const router = { push: jest.fn() };
        global.fetch.mockResolvedValue({ ok: false, status: 503, json: async () => ({ success: false, code: 'PAYMENT_ATTEMPT_NOT_READY', batchId: BATCH_ID }) });
        await expect(startMultiOriginCheckout({ userId: 7, items: [{ type: 'product', externalId: 'p1', quantity: 1 }], previewQuote: sampleQuote, readyBatch, router, payOnline: true })).rejects.toMatchObject({ code: 'PAYMENT_ATTEMPT_NOT_READY' });
        expect(setPendingBatchPayment).toHaveBeenLastCalledWith(7, null);
        expect(getCheckoutBatch).not.toHaveBeenCalled();
        expect(router.push).not.toHaveBeenCalled();
    });

    it('creates reservation once and sends only batchId + quoteVersion to /api/payment/request when quote matches', async () => {
        const readyBatch = {
            batchId: BATCH_ID,
            status: 'Ready',
            quoteVersion: QUOTE_VERSION,
            quote: sampleQuote,
        };
        createCheckoutBatch.mockResolvedValue({ status: 201, batch: readyBatch });
        global.fetch.mockResolvedValue({
            ok: true,
            status: 200,
            json: async () => ({
                success: true,
                batch: { ...readyBatch, status: 'Paid', syncStatus: 'CommitPending', orders: [] },
                gateway: null,
            }),
        });
        const router = { push: jest.fn() };

        const result = await startMultiOriginCheckout({
            userId: 7,
            items: [
                { type: 'product', externalId: 'p1', quantity: 1 },
                { type: 'product', externalId: 'p2', quantity: 1 },
            ],
            couponCode: 'SAVE10',
            previewQuote: sampleQuote,
            router,
        });

        expect(createCheckoutBatch).toHaveBeenCalledWith({
            batchId: BATCH_ID,
            items: [
                { type: 'product', externalId: 'p1', quantity: 1 },
                { type: 'product', externalId: 'p2', quantity: 1 },
            ],
            couponCode: 'SAVE10',
        });
        expect(global.fetch).toHaveBeenCalledWith(
            '/api/payment/request',
            expect.objectContaining({
                method: 'POST',
                body: JSON.stringify({
                    paymentType: 'multi_origin_checkout',
                    batchId: BATCH_ID,
                    quoteVersion: QUOTE_VERSION,
                }),
            }),
        );
        expect(result.paidWithWallet).toBe(true);
        expect(router.push).toHaveBeenCalledWith(`/checkout/result?source=noor&batchId=${BATCH_ID}`);
        expect(clearStoredBatchId).toHaveBeenCalledTimes(1);
        // Does not remove cart items inside orchestrator before result page confirms Paid orders
        expect(useCartStore.getState().items).toHaveLength(2);
    });

    it('pauses without paying when reservation quote differs from preview quote', async () => {
        const readyBatch = {
            batchId: BATCH_ID,
            status: 'Ready',
            quoteVersion: QUOTE_VERSION,
            quote: sampleQuote,
        };
        createCheckoutBatch.mockResolvedValue({ status: 201, batch: readyBatch });
        sameBatchQuote.mockReturnValue(false);

        const result = await startMultiOriginCheckout({
            userId: 7,
            items: [{ type: 'product', externalId: 'p1', quantity: 1 }],
            previewQuote: { ...sampleQuote, totals: { ...sampleQuote.totals, priceInNoor: 999 } },
        });

        expect(result).toEqual({
            success: false,
            quoteChanged: true,
            batch: readyBatch,
        });
        expect(global.fetch).not.toHaveBeenCalled();
    });

    it('reuses confirmed readyBatch without calling checkout again', async () => {
        const readyBatch = {
            batchId: BATCH_ID,
            status: 'Ready',
            quoteVersion: QUOTE_VERSION,
            quote: sampleQuote,
        };
        global.fetch.mockResolvedValue({
            ok: true,
            status: 202,
            json: async () => ({
                success: true,
                batch: { ...readyBatch, status: 'Finalizing' },
                gateway: null,
            }),
        });
        const router = { push: jest.fn() };

        const result = await startMultiOriginCheckout({
            userId: 7,
            items: [{ type: 'product', externalId: 'p1', quantity: 1 }],
            previewQuote: sampleQuote,
            readyBatch,
            router,
        });

        expect(createCheckoutBatch).not.toHaveBeenCalled();
        expect(result.pending).toBe(true);
        expect(router.push).toHaveBeenCalledWith(`/checkout/result?source=noor&batchId=${BATCH_ID}`);
    });

    it('does not remove cart items on stock conflict and clears stored batchId', async () => {
        const stockErr = new Error('موجودی کالا به پایان رسیده است');
        stockErr.code = 'STOCK_UNAVAILABLE';
        stockErr.lines = [{ type: 'product', externalId: 'p2', reason: 'OUT_OF_STOCK', availableQuantity: 0 }];
        createCheckoutBatch.mockRejectedValue(stockErr);

        await expect(
            startMultiOriginCheckout({
                userId: 7,
                items: [
                    { type: 'product', externalId: 'p1', quantity: 1 },
                    { type: 'product', externalId: 'p2', quantity: 1 },
                ],
                previewQuote: sampleQuote,
            }),
        ).rejects.toMatchObject({
            code: 'STOCK_UNAVAILABLE',
            lines: stockErr.lines,
        });

        expect(clearStoredBatchId).toHaveBeenCalledTimes(1);
        expect(useCartStore.getState().items).toHaveLength(2);
    });

    it('submits SEP form when gateway token is returned by /api/payment/request', async () => {
        const submitSpy = jest.spyOn(HTMLFormElement.prototype, 'submit').mockImplementation(() => {});
        global.fetch.mockResolvedValue({
            ok: true,
            status: 200,
            json: async () => ({
                success: true,
                batch: { batchId: BATCH_ID, status: 'AwaitingTopUp' },
                gateway: { token: 'sep-tok-1', gatewayUrl: 'https://sep.shaparak.ir/OnlinePG/OnlinePG', resNum: 'TR-1', amount: 50000 },
            }),
        });

        const result = await payCheckoutBatch({
            batchId: BATCH_ID,
            quoteVersion: QUOTE_VERSION,
            payOnline: true,
        });

        expect(ensurePaymentConnection).toHaveBeenCalledTimes(1);
        expect(submitSpy).toHaveBeenCalledTimes(1);
        expect(result.awaitingPayment).toBe(true);
        submitSpy.mockRestore();
    });

    it('preserves batchId on 503 BATCH_UNAVAILABLE and reuses it with batchIdOverride on retry', async () => {
        const freshBatchId = '99999999-9999-4999-8999-999999999999';
        replaceStoredBatchId.mockReturnValue(freshBatchId);
        const replaceTarget = {
            type: 'cart',
            id: '33333333-3333-4333-8333-333333333333',
            expectedReservationId: '44444444-4444-4444-8444-444444444444',
            expectedStatus: 'Ready',
            expectedTopUpRequestId: null,
        };
        const err503 = Object.assign(new Error('موقتاً در دسترس نیست'), { status: 503, code: 'BATCH_UNAVAILABLE' });
        createCheckoutBatch.mockRejectedValueOnce(err503);
        getCheckoutBatch.mockRejectedValueOnce(Object.assign(new Error('Not found'), { status: 404, code: 'BATCH_NOT_FOUND' }));

        await expect(startMultiOriginCheckout({
            userId: 7,
            items: [{ type: 'product', externalId: 'p1', quantity: 1 }],
            couponCode: 'SAVE10',
            replaceTarget,
            forceFreshBatchId: true,
        })).rejects.toMatchObject({ status: 503, code: 'BATCH_UNAVAILABLE', batchId: freshBatchId, ambiguous: true });
        expect(getCheckoutBatch).toHaveBeenCalledWith(freshBatchId);
        expect(clearStoredBatchId).not.toHaveBeenCalled();

        replaceStoredBatchId.mockClear();
        createCheckoutBatch.mockResolvedValueOnce({
            status: 200,
            batch: { batchId: freshBatchId, status: 'Ready', quoteVersion: QUOTE_VERSION, quote: sampleQuote },
        });
        sameBatchQuote.mockReturnValueOnce(false);
        const retryResult = await startMultiOriginCheckout({
            userId: 7,
            items: [{ type: 'product', externalId: 'p1', quantity: 1 }],
            couponCode: 'SAVE10',
            replaceTarget,
            batchIdOverride: freshBatchId,
            forceFreshBatchId: false,
        });
        expect(replaceStoredBatchId).not.toHaveBeenCalled();
        expect(createCheckoutBatch).toHaveBeenLastCalledWith({
            batchId: freshBatchId,
            items: [{ type: 'product', externalId: 'p1', quantity: 1 }],
            couponCode: 'SAVE10',
            replaceTarget,
        });
        expect(retryResult.quoteChanged).toBe(true);
    });

    it('recovers persisted batch via GET after network timeout without issuing a second batchId and requires quote re-confirmation', async () => {
        const freshBatchId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
        replaceStoredBatchId.mockReturnValue(freshBatchId);
        createCheckoutBatch.mockRejectedValueOnce(new TypeError('Failed to fetch'));
        getCheckoutBatch.mockResolvedValueOnce({
            batchId: freshBatchId,
            status: 'Ready',
            quoteVersion: QUOTE_VERSION,
            quote: { ...sampleQuote, totals: { ...sampleQuote.totals, priceInNoor: 400 } },
        });
        sameBatchQuote.mockReturnValueOnce(false);

        const result = await startMultiOriginCheckout({
            userId: 7,
            items: [{ type: 'product', externalId: 'p1', quantity: 1 }],
            previewQuote: sampleQuote,
            forceFreshBatchId: true,
        });

        expect(replaceStoredBatchId).toHaveBeenCalledTimes(1);
        expect(getCheckoutBatch).toHaveBeenCalledWith(freshBatchId);
        expect(result.quoteChanged).toBe(true);
        expect(result.batch.batchId).toBe(freshBatchId);
        expect(global.fetch).not.toHaveBeenCalled();
    });

    it('keeps batchId and marks ambiguous when response is lost before persistence (GET 404)', async () => {
        const freshBatchId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
        replaceStoredBatchId.mockReturnValue(freshBatchId);
        const abortErr = Object.assign(new Error('The operation was aborted'), { name: 'AbortError' });
        createCheckoutBatch.mockRejectedValueOnce(abortErr);
        getCheckoutBatch.mockRejectedValueOnce(Object.assign(new Error('Not found'), { status: 404, code: 'BATCH_NOT_FOUND' }));

        await expect(startMultiOriginCheckout({
            userId: 7,
            items: [{ type: 'product', externalId: 'p1', quantity: 1 }],
            previewQuote: sampleQuote,
            forceFreshBatchId: true,
        })).rejects.toMatchObject({ name: 'AbortError', batchId: freshBatchId, ambiguous: true });

        expect(getCheckoutBatch).toHaveBeenCalledWith(freshBatchId);
        expect(clearStoredBatchId).not.toHaveBeenCalled();
    });

    it('retains the current payment when storage writes and removals fail but reads work', async () => {
        const api = jest.requireActual('@/lib/checkoutBatchApi');
        const key = 'checkout-batch-payment:71';
        sessionStorage.setItem(key, 'stale');
        const write = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
        const remove = jest.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw new Error('blocked'); });
        try {
            getPendingBatchPayment.mockImplementation(api.getPendingBatchPayment);
            setPendingBatchPayment.mockImplementation(api.setPendingBatchPayment);
            api.setPendingBatchPayment(71, null);
            expect(api.getPendingBatchPayment(71)).toBeNull();
            const ready = { batchId: BATCH_ID, quoteVersion: QUOTE_VERSION, status: 'Ready', quote: sampleQuote };
            createCheckoutBatch.mockResolvedValue({ status: 201, batch: ready });
            global.fetch.mockRejectedValueOnce(new Error('lost payment response'));
            getCheckoutBatch.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ ...ready, status: 'Paid' });
            const args = { userId: 71, items: sampleQuote.groups[0].items, previewQuote: sampleQuote, replaceTarget: { type: 'batch' }, router: { push: jest.fn() } };
            await expect(startMultiOriginCheckout(args)).rejects.toMatchObject({ ambiguous: true, batchId: BATCH_ID });
            expect(api.getPendingBatchPayment(71)).toBe(BATCH_ID);
            await expect(startMultiOriginCheckout(args)).resolves.toMatchObject({ batch: { status: 'Paid' } });
            expect(getCheckoutBatch.mock.calls).toEqual([[BATCH_ID], [BATCH_ID]]);
            expect(createCheckoutBatch).toHaveBeenCalledTimes(1);
            expect(global.fetch).toHaveBeenCalledTimes(1);
            expect(api.getPendingBatchPayment(71)).toBeNull();
        } finally {
            write.mockRestore();
            remove.mockRestore();
            api.setPendingBatchPayment(71, null);
        }
    });

    it('recovers the same paid batch after a lost pay response without a fresh prepare or pay', async () => {
        const router = { push: jest.fn() };
        const ready = { batchId: BATCH_ID, quoteVersion: QUOTE_VERSION, status: 'Ready', quote: sampleQuote };
        createCheckoutBatch.mockResolvedValue({ status: 201, batch: ready });
        const paid = { ...ready, status: 'Paid' };
        global.fetch.mockRejectedValueOnce(new Error('connection reset'));
        getCheckoutBatch.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(paid);
        const args = { userId: 7, items: [{ type: 'product', externalId: 'p1', quantity: 1 }], previewQuote: sampleQuote, replaceTarget: { type: 'batch' }, router };
        await expect(startMultiOriginCheckout(args)).rejects.toMatchObject({ batchId: BATCH_ID, ambiguous: true });
        await expect(startMultiOriginCheckout(args)).resolves.toMatchObject({ batch: paid });
        expect(createCheckoutBatch).toHaveBeenCalledTimes(1);
        expect(global.fetch).toHaveBeenCalledTimes(1);
        expect(getCheckoutBatch).toHaveBeenCalledTimes(2);
        expect(router.push).toHaveBeenCalledWith('/checkout/result?source=noor&batchId=' + BATCH_ID);
    });

    it('uses GET even if pay was never persisted and the batch is still Ready', async () => {
        const router = { push: jest.fn() };
        const ready = { batchId: BATCH_ID, quoteVersion: QUOTE_VERSION, status: 'Ready', quote: sampleQuote };
        createCheckoutBatch.mockResolvedValue({ status: 201, batch: ready });
        global.fetch.mockRejectedValueOnce(new Error('connection reset'));
        getCheckoutBatch.mockResolvedValueOnce(ready);
        await expect(startMultiOriginCheckout({ userId: 7, items: [{ type: 'product', externalId: 'p1', quantity: 1 }], previewQuote: sampleQuote, router })).resolves.toMatchObject({ batch: ready });
        expect(createCheckoutBatch).toHaveBeenCalledTimes(1);
        expect(global.fetch).toHaveBeenCalledTimes(1);
        expect(getCheckoutBatch).toHaveBeenCalledWith(BATCH_ID);
    });

});
