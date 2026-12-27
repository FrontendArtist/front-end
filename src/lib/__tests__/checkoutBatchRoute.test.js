/** @jest-environment node */
jest.mock('next-auth', () => ({ getServerSession: jest.fn() }));
jest.mock('@/lib/auth', () => ({ paymentAuthOptions: { secret: 'test' } }));
jest.mock('next/server', () => ({
    NextResponse: {
        json: jest.fn((body, init) => ({
            status: init?.status || 200,
            headers: init?.headers || {},
            json: async () => body,
            body,
        })),
    },
}));

import { parseBatchSelection } from '@/lib/checkoutBatchRoute';

describe('checkoutBatchRoute parseBatchSelection', () => {
    it('normalizes item types, trims/uppercases coupon, and sorts canonically', () => {
        const result = parseBatchSelection({
            items: [
                { type: 'product', externalId: ' z-prod ', quantity: 2 },
                { type: 'chapter', externalId: 'ch-1', quantity: 1 },
                { type: 'course', externalId: 'c-1', quantity: 1 },
            ],
            couponCode: '  save10 ',
        });

        expect(result.error).toBeUndefined();
        expect(result.value).toEqual({
            couponCode: 'SAVE10',
            items: [
                { type: 'course', externalId: 'c-1', quantity: 1 },
                { type: 'course_chapter', externalId: 'ch-1', quantity: 1 },
                { type: 'product', externalId: 'z-prod', quantity: 2 },
            ],
        });
    });

    it('rejects forbidden financial or identity fields from client', () => {
        expect(parseBatchSelection({
            items: [{ type: 'product', externalId: 'p1', quantity: 1 }],
            priceInNoor: 1,
        }).error).toBeTruthy();

        expect(parseBatchSelection({
            items: [{ type: 'product', externalId: 'p1', quantity: 1, discount: 99 }],
        }).error).toBeTruthy();

        expect(parseBatchSelection({
            items: [{ type: 'product', externalId: 'p1', quantity: 1 }],
            buyerExternalUserId: 'evil-user',
        }).error).toBeTruthy();
    });

    it('rejects duplicate normalized items and digital quantity != 1', () => {
        expect(parseBatchSelection({
            items: [
                { type: 'chapter', externalId: 'ch-1', quantity: 1 },
                { type: 'course_chapter', externalId: 'ch-1', quantity: 1 },
            ],
        }).error).toBeTruthy();

        expect(parseBatchSelection({
            items: [{ type: 'course', externalId: 'c-1', quantity: 2 }],
        }).error).toBeTruthy();
    });

    it('requires valid non-empty UUID batchId when requireBatchId is true', () => {
        expect(parseBatchSelection({
            batchId: 'not-a-uuid',
            items: [{ type: 'product', externalId: 'p1', quantity: 1 }],
        }, { requireBatchId: true }).error).toBeTruthy();

        expect(parseBatchSelection({
            batchId: '00000000-0000-0000-0000-000000000000',
            items: [{ type: 'product', externalId: 'p1', quantity: 1 }],
        }, { requireBatchId: true }).error).toBeTruthy();

        expect(parseBatchSelection({
            batchId: '11111111-1111-4111-8111-111111111111',
            items: [{ type: 'product', externalId: 'p1', quantity: 1 }],
        }, { requireBatchId: true }).error).toBeUndefined();
    });

    it('enforces cart vs batch replaceTarget reservation rules and preserves explicit null expectedTopUpRequestId', () => {
        const items = [{ type: 'product', externalId: 'p1', quantity: 1 }];
        const batchId = '11111111-1111-4111-8111-111111111111';
        const targetId = '22222222-2222-4222-8222-222222222222';
        const resId = '33333333-3333-4333-8333-333333333333';
        const quoteVersion = '44444444-4444-4444-8444-444444444444';

        // Valid cart target preserves expectedTopUpRequestId: null and omits quoteVersion
        const cartValid = parseBatchSelection({
            batchId,
            items,
            replaceTarget: {
                type: 'cart',
                id: targetId,
                expectedReservationId: resId,
                expectedStatus: 'Ready',
                expectedTopUpRequestId: null,
            },
        }, { requireBatchId: true, allowReplaceTarget: true });
        expect(cartValid.error).toBeUndefined();
        expect(cartValid.value.replaceTarget).toEqual({
            type: 'cart',
            id: targetId,
            expectedReservationId: resId,
            expectedStatus: 'Ready',
            expectedTopUpRequestId: null,
        });
        expect(cartValid.value.replaceTarget).not.toHaveProperty('quoteVersion');

        // Missing or empty expectedReservationId for cart rejected
        expect(parseBatchSelection({
            batchId,
            items,
            replaceTarget: { type: 'cart', id: targetId, expectedStatus: 'Ready' },
        }, { requireBatchId: true, allowReplaceTarget: true }).error).toBeTruthy();

        expect(parseBatchSelection({
            batchId,
            items,
            replaceTarget: { type: 'cart', id: targetId, expectedReservationId: '00000000-0000-0000-0000-000000000000' },
        }, { requireBatchId: true, allowReplaceTarget: true }).error).toBeTruthy();

        // quoteVersion disallowed on cart target
        expect(parseBatchSelection({
            batchId,
            items,
            replaceTarget: { type: 'cart', id: targetId, expectedReservationId: resId, quoteVersion },
        }, { requireBatchId: true, allowReplaceTarget: true }).error).toBeTruthy();

        // expectedReservationId disallowed on batch target
        expect(parseBatchSelection({
            batchId,
            items,
            replaceTarget: { type: 'batch', id: targetId, quoteVersion, expectedReservationId: resId },
        }, { requireBatchId: true, allowReplaceTarget: true }).error).toBeTruthy();

        // Valid batch target keeps quoteVersion and omits expectedReservationId
        const batchValid = parseBatchSelection({
            batchId,
            items,
            replaceTarget: {
                type: 'batch',
                id: targetId,
                quoteVersion,
                expectedStatus: 'AwaitingTopUp',
                expectedTopUpRequestId: null,
            },
        }, { requireBatchId: true, allowReplaceTarget: true });
        expect(batchValid.error).toBeUndefined();
        expect(batchValid.value.replaceTarget).toEqual({
            type: 'batch',
            id: targetId,
            quoteVersion,
            expectedStatus: 'AwaitingTopUp',
            expectedTopUpRequestId: null,
        });
        expect(batchValid.value.replaceTarget).not.toHaveProperty('expectedReservationId');
    });
});
