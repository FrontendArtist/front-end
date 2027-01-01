/**
 * @file src/lib/admin/adminOrderTrackingApi.js
 * @description جزئیات و خط زمانی تلاش‌های خرید یک سفارش بای‌مانی (فقط سرور؛ فقط‌مشاهده)
 *
 * جزئیات سفارش با JWT ادمین از بای‌مانی خوانده می‌شود و رکورد تلاش‌های درگاه از استرپی با توکن سرور
 * (STRAPI_API_TOKEN) و فیلتر topUpRequestId. اگر استرپی در دسترس نباشد فقط وضعیت بای‌مانی با هشدار برمی‌گردد.
 * به مرورگر فقط فیلدهای لازم می‌رسد؛ refNum، securePan و hashedCardNumber حتی از استرپی خوانده نمی‌شوند.
 */

import { getAdminCourseOrderDetails, getAdminCourseOrderReceipt } from '../byeMoneyApi';
import { pickShippingOrigin } from '../shippingOrigin';
import { STRAPI_API_URL } from '../api';
import { buildTimeline, normalizePaymentBreakdown, sanitizeAttempt, sanitizeTopUp, summarizeAttempts } from './orderTracking';

// topUpRequestId برای تطبیق با شارژ لازم است. retryCount عمداً خوانده نمی‌شود (همیشه ۰ است).
const ATTEMPT_FIELDS = [
    'topUpRequestId',
    'resNum',
    'rrn',
    'status',
    'lastError',
    'createdAt',
    'updatedAt',
    'tokenIssuedAtUtc',
    'tokenExpiresAtUtc',
    'verifiedAtUtc',
    'lastAttemptAtUtc',
];

export const STRAPI_UNAVAILABLE_WARNING =
    'رکورد تلاش‌های درگاه از استرپی در دسترس نیست؛ فقط وضعیت ثبت‌شده در سامانه مالی نمایش داده می‌شود.';
export const STRAPI_FORBIDDEN_WARNING =
    'عدم دسترسی توکن: استرپی با ۴۰۳ پاسخ داد (مجوز find روی gateway-payment-attempts برای STRAPI_API_TOKEN را بررسی کنید). این به معنی «بدون تلاش» نیست.';

/**
 * @returns {Promise<{ attempts: object[]|null, status: 'ok'|'forbidden'|'error'|'no_token' }>}
 *   attempts=null یعنی تلاش‌ها خوانده نشدند؛ status علت را جدا می‌کند تا مشکل مجوز پنهان نماند.
 */
export async function fetchGatewayAttempts(topUpRequestIds) {
    if (!topUpRequestIds.length) return { attempts: [], status: 'ok' };
    const token = process.env.STRAPI_API_TOKEN;
    if (!token) return { attempts: null, status: 'no_token' };

    const params = new URLSearchParams();
    topUpRequestIds.forEach((id, i) => params.set(`filters[topUpRequestId][$in][${i}]`, id));
    ATTEMPT_FIELDS.forEach((f, i) => params.set(`fields[${i}]`, f));
    params.set('sort', 'createdAt:desc');
    params.set('pagination[pageSize]', '100');

    try {
        const res = await fetch(`${STRAPI_API_URL}/api/gateway-payment-attempts?${params.toString()}`, {
            headers: { Authorization: `Bearer ${token}` },
            cache: 'no-store',
        });
        if (res.status === 403) return { attempts: null, status: 'forbidden' };
        if (!res.ok) return { attempts: null, status: 'error' };
        const body = await res.json();
        const rows = Array.isArray(body?.data) ? body.data : [];
        return { attempts: rows.map(sanitizeAttempt), status: 'ok' };
    } catch {
        return { attempts: null, status: 'error' };
    }
}

/** نام نمایشی ادمین ثبت‌کنندهٔ سفارش دستی (best-effort؛ نبود نام فقط شناسه را می‌گذارد) */
async function fetchAdminDisplayName(documentId) {
    const token = process.env.STRAPI_API_TOKEN;
    if (!token || !documentId) return null;
    try {
        const params = new URLSearchParams();
        params.set('filters[documentId][$eq]', documentId);
        ['firstName', 'lastName', 'username'].forEach((f, i) => params.set(`fields[${i}]`, f));
        const res = await fetch(`${STRAPI_API_URL}/api/users?${params.toString()}`, {
            headers: { Authorization: `Bearer ${token}` },
            cache: 'no-store',
        });
        if (!res.ok) return null;
        const body = await res.json();
        const u = (Array.isArray(body) ? body : body?.data || [])[0];
        if (!u) return null;
        return [u.firstName, u.lastName].filter(Boolean).join(' ') || u.username || null;
    } catch {
        return null;
    }
}

const ADDRESS_FIELDS = ['recipientName', 'recipientPhone', 'province', 'city', 'postalCode', 'fullAddress'];

// آدرس نسخهٔ ثابت ذخیره‌شده در بای‌مانی (I11-O) است؛ فقط فیلدهای نمایشی به مرورگر می‌رسد (version نه).
function sanitizeAddress(a) {
    if (!a || typeof a !== 'object') return null;
    const address = {};
    ADDRESS_FIELDS.forEach((f) => { address[f] = a[f] ?? null; });
    return address;
}

function carrierPendingByPurchase(receipt) {
    const map = new Map();
    for (const item of receipt?.items || []) {
        const since = typeof item?.carrierPaymentPendingSinceUtc === 'string'
            ? item.carrierPaymentPendingSinceUtc.trim()
            : '';
        if (item?.purchaseId && since) map.set(String(item.purchaseId), since);
    }
    return map;
}

function sanitizeItem(i, pendingByPurchase, adminNames) {
    const fromItem = typeof i.carrierPaymentPendingSinceUtc === 'string'
        ? i.carrierPaymentPendingSinceUtc.trim()
        : '';
    const fromReceipt = i.purchaseId ? pendingByPurchase?.get(String(i.purchaseId)) : '';
    const returnAdminId = i.carrierReturnResolvedByExternalUserId ?? null;
    const alertAdminId = i.carrierAlertResolvedByExternalUserId ?? null;
    return {
        purchaseId: i.purchaseId ?? null,
        externalItemId: i.externalItemId ?? null,
        title: i.title ?? null,
        itemType: i.itemType ?? null,
        quantity: i.quantity ?? 1,
        priceInNoor: i.priceInNoor ?? null,
        finalAmountInNoor: i.finalAmountInNoor ?? null,
        financialStatus: i.financialStatus ?? null,
        deliveryStatus: i.deliveryStatus ?? null,
        physicalDeliveryStatus: i.physicalDeliveryStatus ?? null,
        trackingCode: i.trackingCode ?? null,
        trackingProvider: i.trackingProvider ?? null,
        trackingUrl: i.trackingUrl ?? null,
        providerParcelId: i.providerParcelId ?? null,
        carrierParcelQuantity: i.carrierParcelQuantity ?? null,
        cancelledQuantity: Number(i.cancelledQuantity) || 0,
        refundedRegularInNoor: Number(i.refundedRegularInNoor) || 0,
        refundedGiftInNoor: Number(i.refundedGiftInNoor) || 0,
        carrierReturnedAtUtc: i.carrierReturnedAtUtc ?? null,
        carrierReturnResolution: i.carrierReturnResolution ?? null,
        carrierReturnResolutionNote: i.carrierReturnResolutionNote ?? null,
        carrierReturnResolvedAtUtc: i.carrierReturnResolvedAtUtc ?? null,
        carrierReturnResolvedByExternalUserId: returnAdminId,
        carrierReturnResolvedByName: (returnAdminId && adminNames?.get(returnAdminId)) || null,
        carrierAlertCode: i.carrierAlertCode ?? null,
        carrierAlertAtUtc: i.carrierAlertAtUtc ?? null,
        carrierAlertResolution: i.carrierAlertResolution ?? null,
        carrierAlertResolutionNote: i.carrierAlertResolutionNote ?? null,
        carrierAlertResolvedAtUtc: i.carrierAlertResolvedAtUtc ?? null,
        carrierAlertResolvedByExternalUserId: alertAdminId,
        carrierAlertResolvedByName: (alertAdminId && adminNames?.get(alertAdminId)) || null,
        carrierPaymentPendingSinceUtc: fromItem || fromReceipt || null,
        closedParcelRefundStatus: i.closedParcelRefundStatus || 'None',
        closedParcelRefundedAtUtc: i.closedParcelRefundedAtUtc ?? null,
        closedParcelRefundAmountInNoor: i.closedParcelRefundAmountInNoor ?? null,
        closedParcelRefundReason: i.closedParcelRefundReason ?? null,
    };
}

function sanitizeReceipt(r) {
    return {
        purchasedAtUtc: r.purchasedAtUtc ?? null,
        couponCode: r.couponCode ?? null,
        finalAmountInNoor: r.finalAmountInNoor ?? null,
        cartSummary: r.cartSummary ?? null,
        items: (r.items || []).map((i) => ({
            purchaseId: i.purchaseId ?? null,
            externalItemId: i.externalItemId ?? null,
            title: i.title ?? null,
            itemType: i.itemType ?? null,
            quantity: i.quantity ?? 1,
            unitPriceInNoor: i.unitPriceInNoor ?? null,
            baseAmountInNoor: i.baseAmountInNoor ?? null,
            discountAmountInNoor: i.discountAmountInNoor ?? null,
            finalAmountInNoor: i.finalAmountInNoor ?? null,
            deliveryStatus: i.deliveryStatus ?? null,
            physicalDeliveryStatus: i.physicalDeliveryStatus ?? null,
            cancelledQuantity: Number(i.cancelledQuantity) || 0,
            refundedRegularInNoor: Number(i.refundedRegularInNoor) || 0,
            refundedGiftInNoor: Number(i.refundedGiftInNoor) || 0,
            carrierReturnedAtUtc: i.carrierReturnedAtUtc ?? null,
            carrierReturnResolution: i.carrierReturnResolution ?? null,
            providerParcelId: i.providerParcelId ?? null,
        })),
    };
}

/**
 * @param {{ jwt: string, orderId: string, now?: Date }} params
 * @returns {Promise<{ success: true, data: object } | { success: false, status: number, error: string }>}
 */
function sanitizeCancelledPostexShipment(raw) {
    if (!raw || typeof raw !== 'object' || !raw.parcelId) return null;
    return {
        parcelId: String(raw.parcelId),
        statusCode: raw.statusCode ?? null,
        parentCode: raw.parentCode ?? null,
        cancellationStatus: raw.cancellationStatus ?? null,
        cancellationRequestNumber: typeof raw.cancellationRequestNumber === 'string' ? raw.cancellationRequestNumber : null,
        cancellationConfirmedAtUtc: raw.cancellationConfirmedAtUtc ?? null,
        resetAtUtc: raw.resetAtUtc ?? null,
        reason: typeof raw.reason === 'string' ? raw.reason : null,
        costIrr: raw.costIrr ?? null,
        currency: typeof raw.currency === 'string' ? raw.currency : null,
        costRecordedAtUtc: raw.costRecordedAtUtc ?? null,
        refundConfirmedAtUtc: raw.refundConfirmedAtUtc ?? null,
        refundEvidence: typeof raw.refundEvidence === 'string' ? raw.refundEvidence : null,
    };
}

export async function getOrderTracking({ jwt, orderId, now = new Date() }) {
    const res = await getAdminCourseOrderDetails({ jwt, orderId });
    if (!res.success) {
        const status = res.forbidden ? 403 : res.notFound ? 404 : res.unauthorized ? 401 : res.badRequest ? 400 : res.networkError ? 502 : 500;
        return { success: false, status, error: res.error || 'خطا در دریافت جزئیات سفارش' };
    }

    const { buyerExternalUserId, buyerDisplayName, order } = res.data || {};
    if (!order) return { success: false, status: 502, error: 'پاسخ سامانه مالی نامعتبر است.' };

    const warnings = [];
    const gatewayTopUps = (res.data?.gatewayTopUps || []).map(sanitizeTopUp);
    const gatewayById = new Map(gatewayTopUps.map(t => [t.topUpRequestId, t]));
    const topUps = (order.topUps || []).map(t => {
        const base = sanitizeTopUp(t);
        const gw = gatewayById.get(t.topUpRequestId);
        if (!gw) return base;
        return {
            ...base,
            ...gw,
            amountRial: gw.amountRial ?? base.amountRial,
            rialPerNoorSnapshot: gw.rialPerNoorSnapshot ?? base.rialPerNoorSnapshot,
        };
    });
    for (const t of gatewayTopUps) {
        if (!topUps.some(existing => existing.topUpRequestId === t.topUpRequestId)) topUps.push(t);
    }
    const paymentBreakdown = normalizePaymentBreakdown(res.data?.paymentBreakdown);
    const confirmed = gatewayTopUps.filter(t => t.status === 'Confirmed');
    const paymentReference = order.financialStatus === 'Paid'
        ? confirmed.find(t => t.topUpRequestId === order.currentTopUpRequestId)
            || (confirmed.length === 1 && confirmed[0].isShared ? confirmed[0] : null)
        : null;
    const ids = topUps.map((t) => t.topUpRequestId).filter(Boolean);

    // خواندن استرپی و رسید (فقط Paid) موازی؛ شکست هرکدام مانع نمایش بقیه نیست
    const [{ attempts, status: attemptsStatus }, receipt] = await Promise.all([
        fetchGatewayAttempts(ids),
        order.financialStatus === 'Paid'
            ? getAdminCourseOrderReceipt({ jwt, orderId }).catch(() => ({ success: false }))
            : Promise.resolve(null),
    ]);

    if (attemptsStatus === 'forbidden') warnings.push(STRAPI_FORBIDDEN_WARNING);
    else if (attempts === null) warnings.push(STRAPI_UNAVAILABLE_WARNING);
    if (receipt && !receipt.success) warnings.push('رسید سفارش در دسترس نیست.');

    // آدرس از پاسخ جزئیات ادمین بای‌مانی می‌آید (سفارش بدون کالا آدرس ندارد → null)
    const shippingAddress = sanitizeAddress(res.data?.shippingAddress);
    const shippingOrigin = pickShippingOrigin(res.data?.shippingOrigin);

    // سفارش دستی ادمین (I11-AO) + نام ادمین‌های رسیدگی‌کننده به برگشتی/هشدار/آخرین ویرایش
    const adminId = res.data?.createdByAdminExternalUserId ?? null;
    const lastEditedByAdminId = res.data?.lastEditedByAdminExternalUserId ?? null;
    const uniqueAdminIds = new Set(
        [
            adminId,
            lastEditedByAdminId,
            ...(order.items || []).flatMap((item) => [
                item?.carrierReturnResolvedByExternalUserId,
                item?.carrierAlertResolvedByExternalUserId,
            ]),
        ].filter(Boolean)
    );
    const adminNames = new Map(
        await Promise.all([...uniqueAdminIds].map(async (id) => [id, await fetchAdminDisplayName(id)]))
    );

    const adminOrigin = adminId
        ? {
            adminExternalUserId: adminId,
            adminName: adminNames.get(adminId) ?? null,
            freeReason: res.data?.adminFreeReason ?? null,
        }
        : null;

    const lastEditedBy = lastEditedByAdminId
        ? {
            adminExternalUserId: lastEditedByAdminId,
            adminName: adminNames.get(lastEditedByAdminId) ?? null,
        }
        : null;

    const timeline = buildTimeline({ order, topUps, attempts, now });

    return {
        success: true,
        data: {
            order: {
                orderId: order.orderId,
                sourceType: order.sourceType,
                cartId: order.cartId ?? null,
                financialStatus: order.financialStatus,
                deliveryStatus: order.deliveryStatus,
                createdAtUtc: order.createdAtUtc,
                updatedAtUtc: order.updatedAtUtc,
                finalAmountInNoor: order.finalAmountInNoor ?? null,
                itemCount: order.itemCount ?? 0,
                cartStatus: order.cartStatus ?? null,
                expiresAtUtc: order.expiresAtUtc ?? null,
                cartSummary: order.cartSummary ?? null,
                shipmentParcelSuggestion: res.data?.shipmentParcelSuggestion ?? null,
                shipmentParcelSelection: res.data?.shipmentParcelSelection ?? null,
                actualCarrierCostIrr: res.data?.actualCarrierCostIrr ?? null,
                cancelledPostexShipment: sanitizeCancelledPostexShipment(res.data?.cancelledPostexShipment),
                shippingRegularRefundInNoor: Number(order.shippingRegularRefundInNoor) || 0,
                shippingGiftRefundInNoor: Number(order.shippingGiftRefundInNoor) || 0,
                items: (order.items || []).map((item) => sanitizeItem(
                    item,
                    carrierPendingByPurchase(receipt?.success ? receipt.data : null),
                    adminNames,
                )),
            },
            buyer: { externalUserId: buyerExternalUserId ?? null, displayName: buyerDisplayName ?? null },
            topUps,
            paymentReference,
            paymentBreakdown,
            timeline,
            attemptSummary: summarizeAttempts(timeline),
            attemptsAvailable: attempts !== null,
            attemptsStatus,
            receipt: receipt?.success ? sanitizeReceipt(receipt.data) : null,
            shippingAddress,
            shippingOrigin,
            adminOrigin,
            lastEditedBy,
            warnings,
        },
    };
}
