/** @jest-environment jsdom */
jest.mock('next-auth', () => ({ getServerSession: jest.fn() }));
jest.mock('next/server', () => ({
    NextResponse: {
        json: (body, init = {}) => ({ status: init.status || 200, body }),
    },
}));
jest.mock('@/lib/auth', () => ({ paymentAuthOptions: {} }));
jest.mock('@/lib/byeMoneySync', () => ({ BYEMONEY_API_URL: 'http://byemoney.local' }));
jest.mock('@/lib/buyerFacingText', () => ({ buyerFacingText: (text) => text }));

import {
    buildReplaceTarget,
    isTargetReplaceable,
    matchesActiveBatchSelection,
    getOrCreateBatchId,
    getStoredBatchId,
    getPendingBatchPayment,
    setPendingBatchPayment,
    clearStoredBatchReferences,
    replaceStoredBatchId,
    getBatchReasonMessage,
} from '../checkoutBatchApi';
import { parseBatchSelection, parseReplaceTarget } from '../checkoutBatchRoute';
import { isNonEmptyUuid } from '../checkoutReplaceTarget';
import { previewCourseCart } from '../courseCartPreviewApi';
import { getServerSession } from 'next-auth';
import { POST as previewRoutePOST } from '@/app/api/course-carts/preview/route';

const UUID_1 = '11111111-1111-4111-8111-111111111111';
const UUID_2 = '22222222-2222-4222-8222-222222222222';
const UUID_3 = '33333333-3333-4333-8333-333333333333';
const UUID_4 = '44444444-4444-4444-8444-444444444444';
const EMPTY_UUID = '00000000-0000-0000-0000-000000000000';

describe('HOTFIX-GATEWAY-C / FIX-1B contracts and helpers', () => {
    beforeEach(() => {
        sessionStorage.clear();
    });

    test('isNonEmptyUuid accepts valid UUIDs and rejects Guid.Empty and malformed values', () => {
        expect(isNonEmptyUuid(UUID_1)).toBe(true);
        expect(isNonEmptyUuid(`  ${UUID_2}  `)).toBe(true);
        expect(isNonEmptyUuid(EMPTY_UUID)).toBe(false);
        expect(isNonEmptyUuid('')).toBe(false);
        expect(isNonEmptyUuid(null)).toBe(false);
        expect(isNonEmptyUuid('not-a-uuid')).toBe(false);
    });

    test('buildReplaceTarget builds exact contract for cart and batch', () => {
        const cartTarget = buildReplaceTarget({
            cartId: UUID_1,
            reservationId: UUID_4,
            status: 'AwaitingTopUp',
            topUpRequestId: null,
        });
        expect(cartTarget).toEqual({
            type: 'cart',
            id: UUID_1,
            expectedReservationId: UUID_4,
            expectedStatus: 'AwaitingTopUp',
            expectedTopUpRequestId: null,
        });
        expect(cartTarget).not.toHaveProperty('quoteVersion');

        // Without valid server reservationId, cart replaceTarget must not be emitted (no fallback to cartId)
        expect(buildReplaceTarget({
            cartId: UUID_1,
            status: 'Ready',
            topUpRequestId: null,
        })).toBeNull();
        expect(buildReplaceTarget({
            cartId: UUID_1,
            reservationId: EMPTY_UUID,
            status: 'Ready',
            topUpRequestId: null,
        })).toBeNull();

        const batchTarget = buildReplaceTarget({
            batchId: UUID_2,
            quoteVersion: UUID_3,
            status: 'AwaitingTopUp',
            topUpRequestId: UUID_1,
            topUpStatus: 'Pending',
        });
        expect(batchTarget).toEqual({
            type: 'batch',
            id: UUID_2,
            quoteVersion: UUID_3,
            expectedStatus: 'AwaitingTopUp',
            expectedTopUpRequestId: UUID_1,
        });
        expect(batchTarget).not.toHaveProperty('expectedReservationId');
    });

    test('isTargetReplaceable protects Finalizing and confirmed non-exceptional top-ups', () => {
        expect(isTargetReplaceable({ batchId: UUID_1, status: 'Finalizing' })).toBe(false);
        expect(isTargetReplaceable({
            batchId: UUID_1,
            status: 'AwaitingTopUp',
            topUpStatus: 'Confirmed',
            isExceptionalConfirmation: false,
        })).toBe(false);
        expect(isTargetReplaceable({
            batchId: UUID_1,
            status: 'AwaitingTopUp',
            topUpStatus: 'Confirmed',
            isExceptionalConfirmation: true,
        })).toBe(true);
        expect(isTargetReplaceable({ batchId: UUID_1, status: 'Ready' })).toBe(true);
        expect(isTargetReplaceable({ cartId: UUID_1, status: 'AwaitingTopUp', topUpStatus: 'Pending' })).toBe(true);
        expect(isTargetReplaceable({ batchId: UUID_1, status: 'Paid' })).toBe(false);
    });

    test('parseBatchSelection rejects replaceTarget on preview and validates on checkout', () => {
        const baseBody = {
            batchId: UUID_1,
            items: [{ type: 'product', externalId: 'p1', quantity: 2 }],
            couponCode: 'OFF10',
            replaceTarget: {
                type: 'batch',
                id: UUID_2,
                quoteVersion: UUID_3,
                expectedStatus: 'AwaitingTopUp',
                expectedTopUpRequestId: null,
            },
        };

        expect(parseBatchSelection(baseBody, { requireBatchId: false, allowReplaceTarget: false }).error).toBeTruthy();

        const valid = parseBatchSelection(baseBody, { requireBatchId: true, allowReplaceTarget: true });
        expect(valid.error).toBeUndefined();
        expect(valid.value.replaceTarget).toEqual({
            type: 'batch',
            id: UUID_2,
            quoteVersion: UUID_3,
            expectedStatus: 'AwaitingTopUp',
            expectedTopUpRequestId: null,
        });

        expect(parseReplaceTarget({ type: 'cart', id: UUID_2, quoteVersion: UUID_3, expectedReservationId: UUID_4 }).error).toBeTruthy();
        expect(parseReplaceTarget({ type: 'cart', id: UUID_2 }).error).toBeTruthy();
        expect(parseReplaceTarget({ type: 'cart', id: UUID_2, expectedReservationId: EMPTY_UUID }).error).toBeTruthy();
        expect(parseReplaceTarget({ type: 'batch', id: UUID_2, expectedReservationId: UUID_4 }).error).toBeTruthy();
        expect(parseReplaceTarget({ type: 'batch', id: UUID_2, extra: true }).error).toBeTruthy();
        expect(parseReplaceTarget({ type: 'batch', id: UUID_2, expectedStatus: 'Finalizing' }).error).toBeTruthy();
        expect(parseReplaceTarget({ type: 'cart', id: UUID_2, expectedReservationId: UUID_4, expectedTopUpRequestId: null }).value).toEqual({
            type: 'cart',
            id: UUID_2,
            expectedReservationId: UUID_4,
            expectedTopUpRequestId: null,
        });
    });

    test('503 transient messages exist for both CART_UNAVAILABLE and BATCH_UNAVAILABLE', () => {
        expect(getBatchReasonMessage('CART_UNAVAILABLE')).toMatch(/موقت/);
        expect(getBatchReasonMessage('BATCH_UNAVAILABLE')).toMatch(/موقت/);
    });

    test('matchesActiveBatchSelection checks items, quantities, coupon, and addressVersion', () => {
        const batch = {
            batchId: UUID_1,
            status: 'Ready',
            quote: {
                couponCode: 'SAVE',
                addressVersion: 'addr-v1',
                groups: [
                    {
                        groupKey: 'origin-1',
                        items: [{ type: 'product', externalId: 'p1', quantity: 13 }],
                    },
                    {
                        groupKey: 'digital',
                        items: [{ type: 'course', externalId: 'c1', quantity: 1 }],
                    },
                ],
            },
        };
        const matchingItems = [
            { type: 'course', externalId: 'c1', quantity: 1 },
            { type: 'product', externalId: 'p1', quantity: 13 },
        ];

        expect(matchesActiveBatchSelection(batch, matchingItems, 'save', true, { addressVersion: 'addr-v1' })).toBe(true);
        expect(matchesActiveBatchSelection(batch, matchingItems, 'save', true, { addressVersion: 'addr-v2' })).toBe(false);
        expect(matchesActiveBatchSelection(batch, matchingItems, 'OTHER', true, { addressVersion: 'addr-v1' })).toBe(false);
        expect(matchesActiveBatchSelection(
            batch,
            [{ type: 'course', externalId: 'c1', quantity: 1 }, { type: 'product', externalId: 'p1', quantity: 14 }],
            'save',
            true,
            { addressVersion: 'addr-v1' },
        )).toBe(false);
    });

    test('replaceStoredBatchId always issues a fresh batchId', () => {
        const items = [{ type: 'product', externalId: 'p1', quantity: 1 }];
        const first = getOrCreateBatchId('u1', items, 'C1');
        expect(getOrCreateBatchId('u1', items, 'C1')).toBe(first);
        const replaced = replaceStoredBatchId('u1', items, 'C1');
        expect(replaced).not.toBe(first);
        expect(getOrCreateBatchId('u1', items, 'C1')).toBe(replaced);
    });

    test('clearStoredBatchReferences removes only keys matching the target batchId', () => {
        const itemsA = [{ type: 'product', externalId: 'p1', quantity: 1 }];
        const itemsB = [{ type: 'product', externalId: 'p2', quantity: 1 }];
        const batchA = getOrCreateBatchId('u1', itemsA, null);
        const batchB = getOrCreateBatchId('u1', itemsB, null);
        setPendingBatchPayment('u1', batchA);
        setPendingBatchPayment('u2', batchB);

        clearStoredBatchReferences(batchA);

        expect(getStoredBatchId('u1', itemsA, null)).toBeNull();
        expect(getPendingBatchPayment('u1')).toBeNull();
        expect(getStoredBatchId('u1', itemsB, null)).toBe(batchB);
        expect(getPendingBatchPayment('u2')).toBe(batchB);
    });

    test('preview route and client preserve structured stock and coupon error details (H05)', async () => {
        const originalFetch = global.fetch;
        getServerSession.mockResolvedValue({ user: { jwt: 'jwt-1' } });
        try {
            global.fetch = jest.fn().mockResolvedValueOnce({
                ok: false,
                status: 409,
                json: async () => ({
                    code: 'CART_UNAVAILABLE',
                    error: 'تعداد درخواستی بیشتر از موجودی کالا است.',
                    reason: 'INSUFFICIENT_STOCK',
                    lineError: {
                        externalId: 'p1',
                        type: 'product',
                        quantity: 13,
                        reason: 'INSUFFICIENT_STOCK',
                        availableQuantity: 6,
                    },
                }),
            });

            const res = await previewRoutePOST({
                signal: undefined,
                json: async () => ({ items: [{ type: 'product', externalId: 'p1', quantity: 13 }] }),
            });
            expect(res.status).toBe(409);
            expect(res.body).toEqual({
                error: 'تعداد درخواستی بیشتر از موجودی کالا است.',
                code: 'CART_UNAVAILABLE',
                reason: 'INSUFFICIENT_STOCK',
                lineError: {
                    externalId: 'p1',
                    type: 'product',
                    quantity: 13,
                    reason: 'INSUFFICIENT_STOCK',
                    availableQuantity: 6,
                },
            });

            global.fetch = jest.fn().mockResolvedValueOnce({
                ok: false,
                status: 400,
                json: async () => ({
                    code: 'CART_INVALID',
                    reason: 'COUPON_EXHAUSTED',
                    error: 'ظرفیت استفاده از این کد تخفیف به پایان رسیده است.',
                }),
            });

            await expect(previewCourseCart({
                items: [{ type: 'product', externalId: 'p1', quantity: 1 }],
                couponCode: 'LAST1',
            }, 'jwt-1')).rejects.toMatchObject({
                status: 400,
                code: 'CART_INVALID',
                reason: 'COUPON_EXHAUSTED',
            });
        } finally {
            global.fetch = originalFetch;
        }
    });
});
