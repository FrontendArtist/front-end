jest.mock('@/lib/checkoutBatchApi', () => ({
    clearStoredBatchId: jest.fn(),
    createCheckoutBatch: jest.fn(),
    getOrCreateBatchId: jest.fn(),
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
    getOrCreateBatchId,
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
        jest.clearAllMocks();
        global.fetch = jest.fn();
        getOrCreateBatchId.mockReturnValue(BATCH_ID);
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
});
