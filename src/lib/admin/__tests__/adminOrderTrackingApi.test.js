import { getOrderTracking, STRAPI_FORBIDDEN_WARNING, STRAPI_UNAVAILABLE_WARNING } from '../adminOrderTrackingApi';
import { getAdminCourseOrderDetails, getAdminCourseOrderReceipt } from '../../byeMoneyApi';

jest.mock('../../byeMoneyApi', () => ({
    getAdminCourseOrderDetails: jest.fn(),
    getAdminCourseOrderReceipt: jest.fn(),
}));
jest.mock('../../api', () => ({ STRAPI_API_URL: 'http://strapi.test' }));

const ORDER_ID = 'cart:11111111-1111-1111-1111-111111111111';
const T1 = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const NOW = new Date('2026-11-01T12:00:00Z');

const detail = (financialStatus = 'Failed') => ({
    success: true,
    data: {
        buyerExternalUserId: 'u1',
        buyerDisplayName: 'علی',
        order: {
            orderId: ORDER_ID,
            sourceType: 'Cart',
            cartId: '11111111-1111-1111-1111-111111111111',
            createdAtUtc: '2026-11-01T10:00:00Z',
            updatedAtUtc: '2026-11-01T10:30:00Z',
            financialStatus,
            deliveryStatus: 'NotStarted',
            finalAmountInNoor: 50,
            itemCount: 1,
            items: [{ title: 'دوره', itemType: 'Course', priceInNoor: 50, finalAmountInNoor: 50, transactionId: 'SECRET-TX' }],
            topUps: [{ topUpRequestId: T1, status: 'Rejected', amountNoor: 50, createdAtUtc: '2026-11-01T10:10:00Z', gatewayResultKind: 'Failed', clientReferenceCode: 'CLIENT-REF' }],
        },
    },
});

beforeEach(() => {
    getAdminCourseOrderDetails.mockReset();
    getAdminCourseOrderReceipt.mockReset();
    global.fetch = jest.fn();
    process.env.STRAPI_API_TOKEN = 'server-token';
});

describe('getOrderTracking', () => {
    test('دادهٔ انتظار تأیید لغو پستکس و تعداد مرسوله در جزئیات ادمین حفظ می‌شوند', async () => {
        const d = detail('Paid');
        d.data.order.items = [{ itemType: 'Product', purchaseId: 'p1', carrierParcelQuantity: 2 }];
        d.data.order.topUps = [];
        d.data.cancelledPostexShipment = {
            parcelId: 'old-parcel', statusCode: 11307, parentCode: 8,
            cancellationStatus: 'PendingCancellationConfirmation', cancellationRequestNumber: 'ticket-1',
        };
        getAdminCourseOrderDetails.mockResolvedValue(d);
        getAdminCourseOrderReceipt.mockResolvedValue({ success: false });
        global.fetch.mockResolvedValue({ ok: true, status: 200, json: async () => ({ data: [] }) });
        const result = await getOrderTracking({ jwt: 'admin', orderId: ORDER_ID, now: NOW });
        expect(result.success).toBe(true);
        expect(result.data.order.cancelledPostexShipment).toMatchObject({
            cancellationStatus: 'PendingCancellationConfirmation', cancellationRequestNumber: 'ticket-1',
        });
        expect(result.data.order.items[0].carrierParcelQuantity).toBe(2);
    });
    test('تلاش‌ها با توکن سرور، فیلتر $in، fields صریح، pageSize و sort=createdAt:desc خوانده می‌شوند', async () => {
        getAdminCourseOrderDetails.mockResolvedValue(detail());
        global.fetch.mockResolvedValue({ ok: true, status: 200, json: async () => ({ data: [] }) });
        await getOrderTracking({ jwt: 'admin', orderId: ORDER_ID, now: NOW });

        const [url, init] = global.fetch.mock.calls[0];
        const q = new URL(url).searchParams;
        expect(url).toContain('http://strapi.test/api/gateway-payment-attempts?');
        expect(init.headers.Authorization).toBe('Bearer server-token');
        expect(q.get('filters[topUpRequestId][$in][0]')).toBe(T1);
        expect(q.get('sort')).toBe('createdAt:desc');
        expect(q.get('pagination[pageSize]')).toBe('100');
        const fields = [...q.entries()].filter(([k]) => k.startsWith('fields[')).map(([, v]) => v);
        expect(fields).toEqual(expect.arrayContaining(['status', 'lastError', 'tokenIssuedAtUtc', 'tokenExpiresAtUtc', 'createdAt', 'updatedAt']));
        for (const bad of ['refNum', 'securePan', 'hashedCardNumber', 'retryCount']) expect(fields).not.toContain(bad);
    });

    test('لغو کاربر در درگاه در خط زمانی و خلاصه می‌آید و داده‌های حساس به مرورگر نمی‌رسند', async () => {
        getAdminCourseOrderDetails.mockResolvedValue(detail());
        global.fetch.mockResolvedValue({
            ok: true,
            status: 200,
            json: async () => ({
                data: [{
                    id: 1, topUpRequestId: T1, status: 'cancelled', createdAt: '2026-11-01T10:10:01Z',
                    refNum: 'REF-LEAK', rrn: 'RRN-LEAK', securePan: 'PAN-LEAK', hashedCardNumber: 'HASH-LEAK', retryCount: 0,
                }],
            }),
        });
        const res = await getOrderTracking({ jwt: 'admin', orderId: ORDER_ID, now: NOW });
        expect(res.success).toBe(true);
        expect(res.data.timeline.map((e) => e.kind)).toEqual(['cart', 'attempt', 'final']);
        expect(res.data.timeline[1].result.label).toBe('لغو توسط کاربر');
        expect(res.data.attemptSummary.label).toBe('لغو توسط کاربر');
        expect(res.data.attemptsStatus).toBe('ok');
        expect(res.data.timeline[1].clientReferenceCode).toBe("CLIENT-REF");
        const json = JSON.stringify(res.data);
        for (const leak of ['REF-LEAK', 'RRN-LEAK', 'PAN-LEAK', 'HASH-LEAK', 'SECRET-TX', 'retryCount']) {
            expect(json).not.toContain(leak);
        }
    });

    test('استرپی ۴۰۳: خطای عدم دسترسی توکن، جدا از «بدون تلاش»؛ بای‌مانی نمایش داده می‌شود', async () => {
        getAdminCourseOrderDetails.mockResolvedValue(detail());
        global.fetch.mockResolvedValue({ ok: false, status: 403, json: async () => ({}) });
        const res = await getOrderTracking({ jwt: 'admin', orderId: ORDER_ID, now: NOW });
        expect(res.success).toBe(true);
        expect(res.data.attemptsStatus).toBe('forbidden');
        expect(res.data.warnings).toEqual([STRAPI_FORBIDDEN_WARNING]);
        expect(res.data.timeline[1].source).toBe('byemoney');
        expect(res.data.timeline[1].result.label).toBe('شارژ: رد شده');
    });

    test.each([
        ['خطای شبکه', () => global.fetch.mockRejectedValue(new Error('down')), 'error'],
        ['پاسخ ۵۰۰', () => global.fetch.mockResolvedValue({ ok: false, status: 500, json: async () => ({}) }), 'error'],
    ])('استرپی در دسترس نیست (%s): هشدار و صفحه نمی‌شکند', async (_n, arrange, status) => {
        getAdminCourseOrderDetails.mockResolvedValue(detail());
        arrange();
        const res = await getOrderTracking({ jwt: 'admin', orderId: ORDER_ID, now: NOW });
        expect(res.success).toBe(true);
        expect(res.data.attemptsAvailable).toBe(false);
        expect(res.data.attemptsStatus).toBe(status);
        expect(res.data.warnings).toEqual([STRAPI_UNAVAILABLE_WARNING]);
        expect(res.data.order.items).toHaveLength(1);
    });

    test('بدون STRAPI_API_TOKEN درخواستی به استرپی زده نمی‌شود', async () => {
        delete process.env.STRAPI_API_TOKEN;
        getAdminCourseOrderDetails.mockResolvedValue(detail());
        const res = await getOrderTracking({ jwt: 'admin', orderId: ORDER_ID, now: NOW });
        expect(global.fetch).not.toHaveBeenCalled();
        expect(res.data.attemptsStatus).toBe('no_token');
    });

    describe('آدرس تحویل (shippingAddress بای‌مانی، I11-O)', () => {
        const withProduct = (shippingAddress) => {
            const d = detail('Paid');
            d.data.order.items = [{ title: 'کالا', itemType: 'Product', purchaseId: 'p1' }];
            d.data.order.topUps = [];
            if (shippingAddress !== undefined) d.data.shippingAddress = shippingAddress;
            return d;
        };
        const strapiAddressCall = () => global.fetch.mock.calls.find(([u]) => u.includes('/byemoney-carts/'));

        test('از پاسخ بای‌مانی خوانده می‌شود، فقط فیلدهای نمایشی برمی‌گردد و به استرپی درخواستی نمی‌رود', async () => {
            const response = withProduct({
                version: 'v1', city: 'قم', fullAddress: 'خیابان', recipientName: 'علی', recipientPhone: '0912', province: 'قم', postalCode: null, secret: 'X',
            });
            response.data.shippingOrigin = { id: 'ramsar', label: 'رامسر', extra: 'no' };
            response.data.actualCarrierCostIrr = 0;
            getAdminCourseOrderDetails.mockResolvedValue(response);
            getAdminCourseOrderReceipt.mockResolvedValue({ success: false });
            global.fetch.mockResolvedValue({ ok: true, status: 200, json: async () => ({ data: [] }) });
            const res = await getOrderTracking({ jwt: 'admin', orderId: ORDER_ID, now: NOW });
            expect(strapiAddressCall()).toBeUndefined();
            expect(res.data.shippingAddress).toEqual({
                recipientName: 'علی', recipientPhone: '0912', province: 'قم', city: 'قم', postalCode: null, fullAddress: 'خیابان',
            });
            expect(JSON.stringify(res.data.shippingAddress)).not.toContain('secret');
            expect(JSON.stringify(res.data.shippingAddress)).not.toContain('v1');
            expect(res.data.shippingOrigin).toEqual({ id: 'ramsar', label: 'رامسر' });
            expect(res.data.order.actualCarrierCostIrr).toBe(0);
        });

        test.each([
            ['سفارش بدون کالا (فیلد نیست)', () => detail('Failed')],
            ['shippingAddress=null', () => withProduct(null)],
        ])('%s: آدرس null و بدون هشدار', async (_n, make) => {
            getAdminCourseOrderDetails.mockResolvedValue(make());
            getAdminCourseOrderReceipt.mockResolvedValue({ success: false });
            global.fetch.mockResolvedValue({ ok: true, status: 200, json: async () => ({ data: [] }) });
            const res = await getOrderTracking({ jwt: 'admin', orderId: ORDER_ID, now: NOW });
            expect(res.data.shippingAddress).toBeNull();
            expect(res.data.warnings.join(' ')).not.toContain('آدرس');
        });
    });

    test('فیلدهای هشدار مرسوله و شناسهٔ مرسوله برای ادمین حفظ می‌شوند', async () => {
        const withAlert = detail('Paid');
        withAlert.data.order.items = [{
            title: 'کتاب',
            itemType: 'Product',
            purchaseId: 'p1',
            providerParcelId: 'parcel-9',
            carrierAlertCode: 11304,
            carrierAlertAtUtc: '2026-11-19T09:00:00Z',
            carrierAlertResolution: 'DeliveryConfirmed',
            carrierAlertResolutionNote: 'یادداشت ادمین',
            carrierAlertResolvedAtUtc: '2026-11-19T10:00:00Z',
            carrierAlertResolvedByExternalUserId: 'admin-1',
        }];
        withAlert.data.order.topUps = [];
        getAdminCourseOrderDetails.mockResolvedValue(withAlert);
        getAdminCourseOrderReceipt.mockResolvedValue({
            success: true,
            data: {
                purchasedAtUtc: '2026-11-19T09:00:00Z',
                finalAmountInNoor: 50,
                items: [{ purchaseId: 'p1', providerParcelId: 'parcel-9' }],
            },
        });

        const res = await getOrderTracking({ jwt: 'admin', orderId: ORDER_ID, now: NOW });

        expect(res.success).toBe(true);
        expect(res.data.order.items[0]).toMatchObject({
            providerParcelId: 'parcel-9',
            carrierAlertCode: 11304,
            carrierAlertAtUtc: '2026-11-19T09:00:00Z',
            carrierAlertResolution: 'DeliveryConfirmed',
            carrierAlertResolutionNote: 'یادداشت ادمین',
            carrierAlertResolvedByExternalUserId: 'admin-1',
        });
        expect(res.data.receipt.items[0].providerParcelId).toBe('parcel-9');
    });

    test('نشان انتظار پرداخت از رسید ادمین به جزئیات می‌آید و در خود رسید نمی‌ماند', async () => {
        const paid = detail('Paid');
        paid.data.order.items = [{
            title: 'کتاب',
            itemType: 'Product',
            purchaseId: 'p1',
            physicalDeliveryStatus: 'Preparing',
        }];
        paid.data.order.topUps = [];
        getAdminCourseOrderDetails.mockResolvedValue(paid);
        getAdminCourseOrderReceipt.mockResolvedValue({
            success: true,
            data: {
                purchasedAtUtc: '2026-11-19T09:00:00Z',
                finalAmountInNoor: 50,
                items: [{
                    purchaseId: 'p1',
                    providerParcelId: 'parcel-9',
                    carrierPaymentPendingSinceUtc: '2026-11-19T10:00:00Z',
                }],
            },
        });

        const res = await getOrderTracking({ jwt: 'admin', orderId: ORDER_ID, now: NOW });

        expect(res.data.order.items[0].carrierPaymentPendingSinceUtc).toBe('2026-11-19T10:00:00Z');
        expect(res.data.receipt.items[0].carrierPaymentPendingSinceUtc).toBeUndefined();
        expect(res.data.receipt.items[0].providerParcelId).toBe('parcel-9');
    });

    test('فیلدهای برگشت قلم بسته‌شده، از جمله علت، برای ادمین حفظ می‌شوند', async () => {
        const paid = detail('Paid');
        paid.data.order.items = [{
            title: 'کتاب',
            itemType: 'Product',
            purchaseId: 'p1',
            closedParcelRefundStatus: 'Refunded',
            closedParcelRefundedAtUtc: '2026-11-26T10:00:00Z',
            closedParcelRefundAmountInNoor: 70,
            closedParcelRefundReason: 'علت ادمین',
        }];
        paid.data.order.topUps = [];
        getAdminCourseOrderDetails.mockResolvedValue(paid);
        getAdminCourseOrderReceipt.mockResolvedValue({ success: false });
        global.fetch.mockResolvedValue({ ok: true, status: 200, json: async () => ({ data: [] }) });

        const res = await getOrderTracking({ jwt: 'admin', orderId: ORDER_ID, now: NOW });

        expect(res.data.order.items[0]).toMatchObject({
            closedParcelRefundStatus: 'Refunded',
            closedParcelRefundedAtUtc: '2026-11-26T10:00:00Z',
            closedParcelRefundAmountInNoor: 70,
            closedParcelRefundReason: 'علت ادمین',
        });
    });

    test('رسید فقط برای Paid خوانده می‌شود', async () => {
        getAdminCourseOrderDetails.mockResolvedValue(detail('AwaitingPayment'));
        global.fetch.mockResolvedValue({ ok: true, status: 200, json: async () => ({ data: [] }) });
        const res = await getOrderTracking({ jwt: 'admin', orderId: ORDER_ID, now: NOW });
        expect(getAdminCourseOrderReceipt).not.toHaveBeenCalled();
        expect(res.data.receipt).toBeNull();

        getAdminCourseOrderDetails.mockResolvedValue(detail('Paid'));
        getAdminCourseOrderReceipt.mockResolvedValue({ success: true, data: { purchasedAtUtc: 'x', finalAmountInNoor: 50, transactionId: 'SECRET-TX', items: [] } });
        const paid = await getOrderTracking({ jwt: 'admin', orderId: ORDER_ID, now: NOW });
        expect(getAdminCourseOrderReceipt).toHaveBeenCalledTimes(1);
        expect(JSON.stringify(paid.data.receipt)).not.toContain('SECRET-TX');
    });

    test.each([
        [{ success: false, forbidden: true, error: 'x' }, 403],
        [{ success: false, notFound: true, error: 'x' }, 404],
    ])('خطای بای‌مانی %j → وضعیت %i', async (bm, code) => {
        getAdminCourseOrderDetails.mockResolvedValue(bm);
        const res = await getOrderTracking({ jwt: 'admin', orderId: ORDER_ID });
        expect(res).toMatchObject({ success: false, status: code });
    });

    test('paymentBreakdown نرمال‌سازی و عبور داده می‌شود و amountRial در ادغام با gatewayTopUps حفظ می‌شود', async () => {
        const paid = detail('Paid');
        paid.data.order.topUps = [{
            topUpRequestId: T1,
            status: 'Confirmed',
            amountNoor: 30,
            amountRial: 4110,
            rialPerNoorSnapshot: 137,
            createdAtUtc: '2026-11-01T10:10:00Z',
            clientReferenceCode: 'CLIENT-REF',
        }];
        paid.data.gatewayTopUps = [{
            topUpRequestId: T1,
            clientReferenceCode: 'CLIENT-REF',
            bankReferenceNumber: '999888777666',
            status: 'Confirmed',
            amountNoor: 30,
            createdAtUtc: '2026-11-01T10:10:00Z',
            isShared: false,
        }];
        paid.data.paymentBreakdown = {
            giftAmountInNoor: 10,
            regularAmountInNoor: 40,
            isSharedGatewayTopUp: false,
            gatewayTopUpAppliedInNoor: 30,
            gatewayTopUpTotalInNoor: 30,
            gatewayTopUpAmountRial: 4110,
            previousWalletRegularInNoor: 10,
        };
        getAdminCourseOrderDetails.mockResolvedValue(paid);
        getAdminCourseOrderReceipt.mockResolvedValue({ success: false });
        global.fetch.mockResolvedValue({ ok: true, status: 200, json: async () => ({ data: [] }) });

        const res = await getOrderTracking({ jwt: 'admin', orderId: ORDER_ID, now: NOW });

        expect(res.data.topUps[0].amountRial).toBe(4110);
        expect(res.data.topUps[0].rialPerNoorSnapshot).toBe(137);
        expect(res.data.topUps[0].bankReferenceNumber).toBe('999888777666');
        expect(res.data.paymentBreakdown).toMatchObject({
            giftAmountInNoor: 10,
            regularAmountInNoor: 40,
            isSharedGatewayTopUp: false,
            gatewayTopUpAppliedInNoor: 30,
            gatewayTopUpTotalInNoor: 30,
            gatewayTopUpAmountRial: 4110,
            previousWalletRegularInNoor: 10,
        });

        const legacy = detail('Paid');
        legacy.data.order.topUps = [];
        getAdminCourseOrderDetails.mockResolvedValue(legacy);
        const legacyRes = await getOrderTracking({ jwt: 'admin', orderId: ORDER_ID, now: NOW });
        expect(legacyRes.data.paymentBreakdown).toBeNull();
    });

    test('آخرین ویرایش توسط ادمین با نام نمایشی از استرپی برگردانده می‌شود', async () => {
        const d = detail('Paid');
        d.data.lastEditedByAdminExternalUserId = 'admin-doc-1';
        getAdminCourseOrderDetails.mockResolvedValue(d);
        getAdminCourseOrderReceipt.mockResolvedValue({ success: false });
        global.fetch.mockImplementation(async (url) => {
            if (String(url).includes('/api/users?')) {
                return {
                    ok: true,
                    status: 200,
                    json: async () => ([{ firstName: 'محمد', lastName: 'رضایی', username: 'mrezaei' }]),
                };
            }
            return { ok: true, status: 200, json: async () => ({ data: [] }) };
        });

        const res = await getOrderTracking({ jwt: 'admin', orderId: ORDER_ID, now: NOW });

        expect(res.data.lastEditedBy).toEqual({
            adminExternalUserId: 'admin-doc-1',
            adminName: 'محمد رضایی',
        });
    });
});
