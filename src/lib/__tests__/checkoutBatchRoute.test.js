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

    it('requires valid UUID batchId when requireBatchId is true', () => {
        expect(parseBatchSelection({
            batchId: 'not-a-uuid',
            items: [{ type: 'product', externalId: 'p1', quantity: 1 }],
        }, { requireBatchId: true }).error).toBeTruthy();

        expect(parseBatchSelection({
            batchId: '11111111-1111-4111-8111-111111111111',
            items: [{ type: 'product', externalId: 'p1', quantity: 1 }],
        }, { requireBatchId: true }).error).toBeUndefined();
    });
});
