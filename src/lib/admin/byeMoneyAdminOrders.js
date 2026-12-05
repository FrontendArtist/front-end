/**
 * @file src/lib/admin/byeMoneyAdminOrders.js
 * @description دادهٔ صفحهٔ «سفارش‌ها» (فقط بای‌مانی) در پنل ادمین — ADMIN-ORDERS-REDESIGN
 *
 * فقط از APIهای موجود می‌خواند (GET /api/admin/orders (بای‌مانی)، جزئیات سفارش و فهرست برگشت موجودی)
 * و هیچ منطق مالی یا تغییر وضعیتی ندارد. API در هر فراخوانی فقط یک financialStatus/deliveryStatus
 * می‌پذیرد؛ تب‌های چندوضعیتی با چند فراخوانی ترتیبی صفحه‌بندی می‌شوند.
 *
 * تب «نیاز به اقدام» = سفارش‌هایی که موجودی لغوشان برنگشته + سفارش‌های پرداخت‌شده‌ای که هنوز کالایی
 * «ارسال‌نشده» دارند. مورد دوم با پارامتر سروری awaitingShipment=true خوانده می‌شود (SHIP-TRACKING)؛
 * هیچ اسکن صفحه‌به‌صفحه یا خواندن جزئیات تک‌تک سفارش‌ها لازم نیست و شمارنده همان totalCount سرور است.
 * سقف ACTION_PAGE_SIZE فقط برای حجم پاسخ است؛ بیشتر از آن با truncated اعلام می‌شود.
 */

import { getAdminCourseOrders, getAdminCourseOrderDetails, getPendingPhysicalRestocks, CourseOrderId } from '../byeMoneyApi';
import { lookupPeople } from '../courseOrderSettlementRoute';
import { findStrapiUserIdForByeMoney, findStrapiUserIdsForByeMoney } from './adminOrdersApi';
import { mapByeMoneyOrderRow } from './orderTracking';
import { carrierReturnStatusOf, carrierAlertStatusOf, closedParcelRefundStatusOf, shortOrderNumber } from './orderDisplay';

export const ORDER_TABS = ['action', 'in_transit', 'all', 'paid', 'pending', 'canceled'];
export const DEFAULT_TAB = 'action';

/** فیلترهای API برای هر تب (به ترتیب نمایش). تب action جداگانه ساخته می‌شود. */
const TAB_FILTERS = {
    in_transit: [{ inTransit: true }],
    all: [{}],
    paid: [{ financialStatus: 'Paid' }],
    pending: [{ financialStatus: 'Processing' }, { financialStatus: 'AwaitingPayment' }, { financialStatus: 'RequiresReview' }],
    canceled: [{ financialStatus: 'Failed' }, { financialStatus: 'Expired' }],
};

const ACTION_CANDIDATE_FILTERS = [{ awaitingShipment: true }];
export const ACTION_PAGE_SIZE = 100;
const DETAIL_CONCURRENCY = 8;
const SHIPPED_STATES = new Set(['Shipped', 'Delivered', 'Cancelled']);

export function normalizeTab(tab) {
    return ORDER_TABS.includes(tab) ? tab : DEFAULT_TAB;
}

/** ورودی query string → فیلترهای معتبر صفحه */
export function readOrderFilters(source) {
    const get = (k) => (typeof source?.get === 'function' ? source.get(k) : source?.[k]);
    const one = (v) => (Array.isArray(v) ? v[0] : v);
    const q = String(one(get('q')) || '').trim().slice(0, 100);
    const orderSearch = String(one(get('orderSearch')) || '').trim().slice(0, 100);
    return {
        tab: normalizeTab(one(get('tab'))),
        q: q || orderSearch,
        orderSearch: orderSearch || undefined,
        view: one(get('view')) === 'restock' ? 'restock' : null,
    };
}

/** تشخیص جستجوی صریح شناسه/کد سفارش (بدون نیاز به جستجوی کاربر در استرپی) */
export function isExplicitOrderSearch(q) {
    const s = String(q || '').trim();
    if (!s) return false;
    if (/^(cart|topup|purchase):/i.test(s)) return true;
    if (/^#[0-9a-f-]{4,36}$/i.test(s)) return true;
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) return true;
    if (/^(?=.*[a-f])[0-9a-f]{8}$/i.test(s)) return true;
    return false;
}

function matchesOrderSearch(orderId, orderSearch) {
    if (!orderSearch) return true;
    const needle = String(orderSearch).trim().replace(/^#/, '').toLowerCase();
    if (!needle) return true;
    const id = String(orderId || '').toLowerCase();
    const short = shortOrderNumber(orderId).toLowerCase();
    return id === needle || id.endsWith(`:${needle}`) || short.startsWith(needle) || id.includes(needle);
}

// ── کمک‌کارها ───────────────────────────────────────────────────────────────

async function mapLimit(list, limit, fn) {
    const out = new Array(list.length);
    let next = 0;
    async function worker() {
        while (next < list.length) {
            const i = next++;
            out[i] = await fn(list[i], i);
        }
    }
    await Promise.all(Array.from({ length: Math.min(limit, list.length) }, worker));
    return out;
}

async function fetchPage(jwt, filter, page, pageSize, buyer, orderSearch) {
    const res = await getAdminCourseOrders({
        jwt,
        page,
        pageSize,
        buyerExternalUserId: buyer || undefined,
        orderSearch: orderSearch || undefined,
        ...filter,
    });
    if (res.success && res.data) {
        return { items: res.data.items || [], totalCount: res.data.totalCount || 0 };
    }
    return { items: [], totalCount: 0, error: res.error || 'خطا در دریافت سفارش‌های سامانه مالی', forbidden: Boolean(res.forbidden) };
}

/** بازهٔ [localStart, localStart+take) از یک فیلتر؛ با pageSize ثابت حداکثر دو صفحه */
async function fetchSlice(jwt, filter, localStart, take, pageSize, buyer, orderSearch) {
    const firstPage = Math.floor(localStart / pageSize) + 1;
    const lastPage = Math.floor((localStart + take - 1) / pageSize) + 1;
    const first = await fetchPage(jwt, filter, firstPage, pageSize, buyer, orderSearch);
    let items = first.items;
    let error = first.error;
    if (!error && lastPage > firstPage) {
        const second = await fetchPage(jwt, filter, lastPage, pageSize, buyer, orderSearch);
        items = [...items, ...second.items];
        error = second.error;
    }
    const offset = localStart - (firstPage - 1) * pageSize;
    return { items: items.slice(offset, offset + take), error };
}

/** صفحه‌بندی متوالی روی چند فیلتر (ترتیب فیلترها حفظ می‌شود) */
async function fetchFiltered(jwt, filters, { start, limit, buyer, orderSearch }) {
    const probes = await Promise.all(filters.map((f) => fetchPage(jwt, f, 1, 1, buyer, orderSearch)));
    const forbidden = probes.some((p) => p.forbidden);
    let warning = probes.some((p) => p.error);
    const totals = probes.map((p) => p.totalCount);
    const totalCount = totals.reduce((a, b) => a + b, 0);

    const items = [];
    let cursor = start;
    let remaining = limit;
    let base = 0;
    for (let i = 0; i < filters.length; i++) {
        if (remaining > 0 && cursor < base + totals[i]) {
            const localStart = cursor - base;
            const take = Math.min(remaining, totals[i] - localStart);
            const r = await fetchSlice(jwt, filters[i], localStart, take, limit, buyer, orderSearch);
            if (r.error) warning = true;
            items.push(...r.items);
            cursor += r.items.length;
            remaining -= r.items.length;
        }
        base += totals[i];
    }
    return { items, totalCount, warning, forbidden };
}

async function countFiltered(jwt, filters, buyer, orderSearch) {
    const probes = await Promise.all(filters.map((f) => fetchPage(jwt, f, 1, 1, buyer, orderSearch)));
    if (probes.some((p) => p.error)) return null;
    return probes.reduce((s, p) => s + p.totalCount, 0);
}

/** آیا سفارش هنوز کالای ارسال‌نشده (و لغونشده) دارد؟ */
export function hasUnshippedItems(order) {
    return (order?.items || []).some((i) => {
        if (String(i?.itemType || '').toLowerCase() !== 'product') return false;
        const qty = Number(i.quantity) > 0 ? Number(i.quantity) : 1;
        if ((Number(i.cancelledQuantity) || 0) >= qty) return false;
        return !SHIPPED_STATES.has(i.physicalDeliveryStatus);
    });
}

/** جزئیات سفارش ادمین → همان شکل ردیف فهرست */
function rowFromDetails(details) {
    const o = details.order || {};
    const refunded = (o.items || []).reduce(
        (s, i) => s + (Number(i.refundedRegularInNoor) || 0) + (Number(i.refundedGiftInNoor) || 0),
        0
    );
    return {
        orderId: o.orderId,
        sourceType: o.sourceType,
        cartId: o.cartId ?? null,
        createdAtUtc: o.createdAtUtc,
        updatedAtUtc: o.updatedAtUtc,
        financialStatus: o.financialStatus,
        deliveryStatus: o.deliveryStatus,
        needsShipment: typeof o.needsShipment === 'boolean' ? o.needsShipment : (o.financialStatus === 'Paid' && hasUnshippedItems(o)),
        finalAmountInNoor: o.finalAmountInNoor ?? null,
        itemCount: o.itemCount ?? (o.items || []).length,
        topUpAttemptCount: (o.topUps || []).length,
        buyerExternalUserId: details.buyerExternalUserId,
        buyerDisplayName: details.buyerDisplayName,
        refundedAmountInNoor: refunded,
        carrierReturnStatus: carrierReturnStatusOf(o.items),
        carrierAlertStatus: carrierAlertStatusOf(o.items),
        closedParcelRefundStatus: closedParcelRefundStatusOf(o.items),
    };
}

/** سفارش‌هایی که برگشت موجودی لغوشان رها شده (BND-05) */
async function getRestockOrderIds(jwt) {
    const res = await getPendingPhysicalRestocks({ jwt });
    if (!res.success) return { ids: [], error: res.forbidden ? null : res.error };
    const ids = [...new Set((res.data || []).filter((r) => r.abandoned).map((r) => CourseOrderId.for('Cart', r.cartId)))];
    return { ids, error: null };
}

async function getRestockRows(jwt, ids) {
    const rows = await mapLimit(ids, DETAIL_CONCURRENCY, async (orderId) => {
        const res = await getAdminCourseOrderDetails({ jwt, orderId });
        return res.success && res.data?.order ? { ...rowFromDetails(res.data), restockPending: true } : null;
    });
    return { rows: rows.filter(Boolean), warning: rows.some((r) => !r) };
}

/** سفارش‌های Paid با قلم کالای ارسال‌نشده؛ فیلتر در سرور اعمال می‌شود و شمارنده واقعی است */
async function getAwaitingShipmentRows(jwt, buyer, orderSearch) {
    const { items, totalCount, error, forbidden } = await fetchPage(
        jwt, ACTION_CANDIDATE_FILTERS[0], 1, ACTION_PAGE_SIZE, buyer, orderSearch);
    return {
        rows: items.map((row) => ({ ...row, needsShipment: row.needsShipment ?? true })),
        warning: Boolean(error),
        truncated: totalCount > items.length,
        forbidden,
    };
}

/** سفارش‌های دارای برگشتی/هشدار پستیِ تعیین‌تکلیف‌نشده یا قلم بسته‌شده بدون تسویه با برگشت نور ثبت‌نشده */
async function getCarrierActionRows(jwt, buyer, orderSearch) {
    const { items, totalCount, error, forbidden } = await fetchPage(
        jwt, { needsCarrierAction: true }, 1, ACTION_PAGE_SIZE, buyer, orderSearch);
    return {
        rows: items.map((row) => ({ ...row, needsCarrierAction: true })),
        warning: Boolean(error),
        truncated: totalCount > items.length,
        forbidden,
    };
}

const CLOSED_REFUND_PRIORITY = { NotRefunded: 3, ManualReview: 2, Refunded: 1, None: 0 };

function pickCarrierStatus(a, b) {
    if (a === 'PendingReview' || b === 'PendingReview') return 'PendingReview';
    if (a && a !== 'None') return a;
    if (b && b !== 'None') return b;
    return 'None';
}

function pickClosedRefundStatus(a, b) {
    const sa = a || 'None';
    const sb = b || 'None';
    return (CLOSED_REFUND_PRIORITY[sa] ?? 0) >= (CLOSED_REFUND_PRIORITY[sb] ?? 0) ? sa : sb;
}

function mergeActionRows(...lists) {
    const byId = new Map();
    for (const list of lists) {
        for (const r of list || []) {
            if (!r?.orderId) continue;
            const prev = byId.get(r.orderId);
            if (!prev) {
                byId.set(r.orderId, { ...r });
                continue;
            }
            byId.set(r.orderId, {
                ...prev,
                ...r,
                needsShipment: Boolean(prev.needsShipment || r.needsShipment),
                needsCarrierAction: Boolean(prev.needsCarrierAction || r.needsCarrierAction),
                restockPending: Boolean(prev.restockPending || r.restockPending),
                carrierReturnStatus: pickCarrierStatus(prev.carrierReturnStatus, r.carrierReturnStatus),
                carrierAlertStatus: pickCarrierStatus(prev.carrierAlertStatus, r.carrierAlertStatus),
                closedParcelRefundStatus: pickClosedRefundStatus(prev.closedParcelRefundStatus, r.closedParcelRefundStatus),
            });
        }
    }
    return [...byId.values()].sort((a, b) => new Date(b.createdAtUtc || 0) - new Date(a.createdAtUtc || 0));
}

async function resolveBuyerIds(jwt, q) {
    if (!q) return null;
    if (typeof findStrapiUserIdsForByeMoney === 'function') {
        return findStrapiUserIdsForByeMoney(jwt, q);
    }
    const id = await findStrapiUserIdForByeMoney(jwt, q);
    if (id === null) return null;
    return id === '__USER_NOT_FOUND__' ? [] : [id];
}

async function resolveSearchTarget(jwt, q, explicitOrderSearch) {
    if (explicitOrderSearch) {
        return { buyerIds: null, orderSearch: explicitOrderSearch };
    }
    const trimmed = String(q || '').trim();
    if (!trimmed) {
        return { buyerIds: null, orderSearch: null };
    }
    if (isExplicitOrderSearch(trimmed)) {
        return { buyerIds: null, orderSearch: trimmed };
    }
    const buyerIds = await resolveBuyerIds(jwt, trimmed);
    if (Array.isArray(buyerIds) && buyerIds.length === 0 && /^\d{4,8}$/.test(trimmed)) {
        return { buyerIds: null, orderSearch: trimmed };
    }
    return { buyerIds, orderSearch: null };
}

function dedupeAndSortByDate(rows) {
    const seen = new Set();
    const unique = [];
    for (const r of rows) {
        if (!r?.orderId || seen.has(r.orderId)) continue;
        seen.add(r.orderId);
        unique.push(r);
    }
    return unique.sort((a, b) => new Date(b.createdAtUtc || 0) - new Date(a.createdAtUtc || 0));
}

async function getActionRows(jwt, buyer, restockIds, orderSearch) {
    const [restock, awaiting, carrierAction] = await Promise.all([
        getRestockRows(jwt, restockIds),
        getAwaitingShipmentRows(jwt, buyer, orderSearch),
        getCarrierActionRows(jwt, buyer, orderSearch),
    ]);
    let restockRows = buyer ? restock.rows.filter((r) => r.buyerExternalUserId === buyer) : restock.rows;
    if (orderSearch) {
        restockRows = restockRows.filter((r) => matchesOrderSearch(r.orderId, orderSearch));
    }
    const rows = mergeActionRows(restockRows, awaiting.rows, carrierAction.rows);
    return {
        rows,
        warning: restock.warning || awaiting.warning || carrierAction.warning,
        truncated: awaiting.truncated || carrierAction.truncated,
        forbidden: awaiting.forbidden || carrierAction.forbidden,
    };
}

async function getActionRowsForBuyers(jwt, buyerIds, restockIds, orderSearch) {
    if (!buyerIds || buyerIds.length === 1) {
        return getActionRows(jwt, buyerIds?.[0] || null, restockIds, orderSearch);
    }
    const [restock, awaitingList, carrierList] = await Promise.all([
        getRestockRows(jwt, restockIds),
        Promise.all(buyerIds.map((b) => getAwaitingShipmentRows(jwt, b))),
        Promise.all(buyerIds.map((b) => getCarrierActionRows(jwt, b))),
    ]);
    const buyerSet = new Set(buyerIds);
    const restockRows = restock.rows.filter((r) => buyerSet.has(r.buyerExternalUserId));
    const rows = mergeActionRows(
        restockRows,
        awaitingList.flatMap((a) => a.rows),
        carrierList.flatMap((c) => c.rows)
    );
    return {
        rows,
        warning: restock.warning || awaitingList.some((a) => a.warning) || carrierList.some((c) => c.warning),
        truncated: awaitingList.some((a) => a.truncated) || carrierList.some((c) => c.truncated),
        forbidden: awaitingList.some((a) => a.forbidden) || carrierList.some((c) => c.forbidden),
    };
}

async function countFilteredForBuyers(jwt, filters, buyerIds, orderSearch) {
    if (!buyerIds || buyerIds.length === 1) {
        return countFiltered(jwt, filters, buyerIds?.[0] || null, orderSearch);
    }
    const counts = await Promise.all(buyerIds.map((b) => countFiltered(jwt, filters, b)));
    if (counts.some((c) => c === null)) return null;
    return counts.reduce((sum, c) => sum + c, 0);
}

async function withPeople(jwt, rows) {
    let people = new Map();
    try {
        people = await lookupPeople(jwt, rows.map((r) => r.buyerExternalUserId));
    } catch {
        // نبود نام استرپی مانع نمایش سفارش نیست
    }
    return rows.map((r) => {
        const row = mapByeMoneyOrderRow(r);
        const person = people.get(r.buyerExternalUserId);
        return {
            ...row,
            needsShipment: typeof r.needsShipment === 'boolean' ? r.needsShipment : Boolean(row.needsShipment),
            needsCarrierAction: Boolean(r.needsCarrierAction),
            restockPending: Boolean(r.restockPending),
            closedParcelRefundStatus: row.closedParcelRefundStatus || r.closedParcelRefundStatus || 'None',
            buyerName: person?.name || r.buyerDisplayName || null,
            buyerPhone: person?.phone || null,
        };
    });
}

// ── API عمومی ماژول ───────────────────────────────────────────────────────

/**
 * فهرست سفارش‌های یک تب.
 * @returns {Promise<{ orders: object[], total: number, hasMore: boolean, warning: boolean,
 *   truncated: boolean, forbidden: boolean, restockIds: string[], restockError: string|null }>}
 */
export async function getByeMoneyAdminOrders(jwt, { tab, q, orderSearch: explicitOrderSearch, view, start = 0, limit = 20 } = {}) {
    const empty = { orders: [], total: 0, hasMore: false, warning: false, truncated: false, forbidden: false };
    const { buyerIds, orderSearch } = await resolveSearchTarget(jwt, q, explicitOrderSearch);
    const restock = await getRestockOrderIds(jwt);
    const base = { restockIds: restock.ids, restockError: restock.error };
    if (Array.isArray(buyerIds) && buyerIds.length === 0) return { ...empty, ...base };

    if (view === 'restock') {
        const r = await getRestockRows(jwt, restock.ids);
        const buyerSet = buyerIds ? new Set(buyerIds) : null;
        let rows = buyerSet ? r.rows.filter((x) => buyerSet.has(x.buyerExternalUserId)) : r.rows;
        if (orderSearch) {
            rows = rows.filter((x) => matchesOrderSearch(x.orderId, orderSearch));
        }
        const sliced = rows.slice(start, start + limit);
        return {
            ...empty,
            ...base,
            orders: await withPeople(jwt, sliced),
            total: rows.length,
            hasMore: start + sliced.length < rows.length && sliced.length > 0,
            warning: r.warning,
        };
    }

    if (normalizeTab(tab) === 'action') {
        const r = await getActionRowsForBuyers(jwt, buyerIds, restock.ids, orderSearch);
        const sliced = r.rows.slice(start, start + limit);
        return {
            ...empty,
            ...base,
            orders: await withPeople(jwt, sliced),
            total: r.rows.length,
            hasMore: start + sliced.length < r.rows.length && sliced.length > 0,
            warning: r.warning,
            truncated: r.truncated,
            forbidden: r.forbidden,
        };
    }

    const filters = TAB_FILTERS[normalizeTab(tab)];
    if (!buyerIds || buyerIds.length === 1) {
        const r = await fetchFiltered(jwt, filters, { start, limit, buyer: buyerIds?.[0] || null, orderSearch });
        return {
            ...empty,
            ...base,
            orders: await withPeople(jwt, r.items),
            total: r.totalCount,
            hasMore: start + r.items.length < r.totalCount && r.items.length > 0,
            warning: r.warning,
            forbidden: r.forbidden,
        };
    }

    const results = await Promise.all(
        buyerIds.map((b) => fetchFiltered(jwt, filters, { start: 0, limit: start + limit, buyer: b }))
    );
    const merged = dedupeAndSortByDate(results.flatMap((res) => res.items));
    const sliced = merged.slice(start, start + limit);
    const totalCount = results.reduce((sum, res) => sum + res.totalCount, 0);
    return {
        ...empty,
        ...base,
        orders: await withPeople(jwt, sliced),
        total: totalCount,
        hasMore: start + sliced.length < totalCount && sliced.length > 0,
        warning: results.some((res) => res.warning),
        forbidden: results.some((res) => res.forbidden),
    };
}

/** شمارندهٔ تب‌ها (با همان جستجوی خریدار یا کد سفارش). action در صورت داشتن فهرست همان تب از طول آن گرفته می‌شود. */
export async function getByeMoneyOrderCounts(jwt, { q, orderSearch: explicitOrderSearch, actionCount } = {}) {
    const { buyerIds, orderSearch } = await resolveSearchTarget(jwt, q, explicitOrderSearch);
    if (Array.isArray(buyerIds) && buyerIds.length === 0) {
        return { action: 0, in_transit: 0, all: 0, paid: 0, pending: 0, canceled: 0 };
    }
    const [in_transit, all, paid, pending, canceled, action] = await Promise.all([
        countFilteredForBuyers(jwt, TAB_FILTERS.in_transit, buyerIds, orderSearch),
        countFilteredForBuyers(jwt, TAB_FILTERS.all, buyerIds, orderSearch),
        countFilteredForBuyers(jwt, TAB_FILTERS.paid, buyerIds, orderSearch),
        countFilteredForBuyers(jwt, TAB_FILTERS.pending, buyerIds, orderSearch),
        countFilteredForBuyers(jwt, TAB_FILTERS.canceled, buyerIds, orderSearch),
        actionCount !== undefined
            ? actionCount
            : getRestockOrderIds(jwt).then((r) => getActionRowsForBuyers(jwt, buyerIds, r.ids, orderSearch)).then((r) => r.rows.length).catch(() => null),
    ]);
    return { action, in_transit, all, paid, pending, canceled };
}
