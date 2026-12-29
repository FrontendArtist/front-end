/**
 * @file src/lib/admin/adminByeMoneyClient.js
 * @description فراخوانی سمت مرورگر routeهای سروری ادمین بای‌مانی (BND-07)
 *
 * مرورگر توکن نمی‌فرستد؛ route سروری JWT را از نشست می‌خواند. شکل خروجی همان نتیجهٔ
 * نرمال‌شدهٔ `byeMoneyApi` است تا رفتار خطا و fallback کامپوننت‌ها تغییر نکند.
 */

async function callAdminRoute(url, init = {}) {
    try {
        const response = await fetch(url, { cache: 'no-store', ...init });
        const json = await response.json().catch(() => ({}));
        return { ...json, success: response.ok && json?.success !== false, status: response.status };
    } catch (err) {
        if (err?.name === 'AbortError') throw err;
        return { success: false, status: 0, error: 'خطا در ارتباط با سرور.' };
    }
}

export function sendAdminNoorGift({ externalUserIds, amountNoor, reason, idempotencyKey }) {
    return callAdminRoute('/api/admin/noor-gifts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify({ externalUserIds, amountNoor, reason }),
    });
}

export function createAdminAssistedTopUp({
    beneficiaryExternalUserId, amountToman, amountRial, receipt, externalTransactionId, idempotencyKey,
}) {
    const formData = new FormData();
    formData.append('beneficiaryExternalUserId', String(beneficiaryExternalUserId ?? ''));
    formData.append('amountToman', String(amountToman ?? ''));
    formData.append('amountRial', String(amountRial ?? ''));
    if (receipt) formData.append('receipt', receipt);
    if (externalTransactionId) formData.append('externalTransactionId', externalTransactionId);
    return callAdminRoute('/api/admin/topups/assisted', {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey },
        body: formData,
    });
}

export async function getAdminBatchBalances({ userIds }) {
    const result = await callAdminRoute('/api/admin/wallets/batch-balances', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userIds }),
    });
    return { balances: {}, ...result };
}

export function getAdminOrderReceipt({ orderId, signal }) {
    return callAdminRoute(`/api/admin/byemoney-orders/${encodeURIComponent(orderId)}/receipt`, { signal });
}

// ── خروج نور توسط ادمین (I11-W) ────────────────────────────────────────────

export function listAdminNoorWithdrawals({ status, userExternalId, limit } = {}) {
    const params = new URLSearchParams();
    if (status) params.set('status', status);
    if (userExternalId) params.set('userExternalId', userExternalId);
    if (limit) params.set('limit', String(limit));
    const query = params.toString();
    return callAdminRoute(`/api/admin/noor-withdrawals${query ? `?${query}` : ''}`);
}

/** fields: نام‌های API (operationId, userExternalId, kind, relatedTopUpId, amountRial, ...)؛ نور را سرور حساب می‌کند. */
export function createAdminNoorWithdrawal({ fields, receipt }) {
    const formData = new FormData();
    Object.entries(fields || {}).forEach(([name, value]) => {
        if (value !== undefined && value !== null && value !== '') formData.append(name, String(value));
    });
    if (receipt) formData.append('receipt', receipt);
    return callAdminRoute('/api/admin/noor-withdrawals', { method: 'POST', body: formData });
}

export function markAdminNoorWithdrawalPaid({ id, paymentReference, receipt }) {
    const formData = new FormData();
    formData.append('paymentReference', paymentReference ?? '');
    if (receipt) formData.append('receipt', receipt);
    return callAdminRoute(`/api/admin/noor-withdrawals/${encodeURIComponent(id)}/payment`, {
        method: 'POST',
        body: formData,
    });
}

export function reverseAdminNoorWithdrawal({ id, reason }) {
    return callAdminRoute(`/api/admin/noor-withdrawals/${encodeURIComponent(id)}/reverse`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
    });
}

export function listAdminRefundableTopUps({ userExternalId, search }) {
    return callAdminRoute(`/api/admin/noor-withdrawals/refundable-topups?userExternalId=${encodeURIComponent(userExternalId ?? '')}${search ? `&search=${encodeURIComponent(search)}` : ''}`);
}

/** نرخ فعلی (ریال به ازای هر نور) برای معادل تخمینی فرم؛ خروجی { rialPerNoor }. */
export function getAdminNoorWithdrawalRate() {
    return callAdminRoute('/api/admin/noor-withdrawals/conversion-rate');
}

export const adminNoorWithdrawalReceiptUrl = (id) =>
    `/api/admin/noor-withdrawals/${encodeURIComponent(id)}/receipt`;

// ── مدیریت مناطق و مبدأهای ارسال (I18 / SHIP-ADMIN-A) ─────────────────────

export function listAdminShippingRegions() {
    return callAdminRoute('/api/admin/shipping-regions');
}

export function createAdminShippingRegion({ code, displayName, isActive = false }) {
    return callAdminRoute('/api/admin/shipping-regions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, displayName, isActive: Boolean(isActive) }),
    });
}

export function updateAdminShippingRegion({ regionId, displayName, isActive }) {
    const body = {};
    if (displayName !== undefined) body.displayName = displayName;
    if (isActive !== undefined) body.isActive = isActive;
    return callAdminRoute(`/api/admin/shipping-regions/${encodeURIComponent(regionId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    });
}

export function listAdminShippingRegionOperators(regionId) {
    return callAdminRoute(`/api/admin/shipping-regions/${encodeURIComponent(regionId)}/operators`);
}

export function listAdminShippingRegionOperatorCandidates(search = '') {
    const query = typeof search === 'string' && search.trim()
        ? `?search=${encodeURIComponent(search.trim())}`
        : '';
    return callAdminRoute(`/api/admin/shipping-regions/operator-candidates${query}`);
}

export function assignAdminShippingRegionOperator({ regionId, userId }) {
    return callAdminRoute(`/api/admin/shipping-regions/${encodeURIComponent(regionId)}/operators`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId }),
    });
}

export function removeAdminShippingRegionOperator({ regionId, userId }) {
    return callAdminRoute(
        `/api/admin/shipping-regions/${encodeURIComponent(regionId)}/operators/${encodeURIComponent(userId)}`,
        { method: 'DELETE' },
    );
}

export function listAdminShippingOrigins({ regionId, isActive } = {}) {
    const params = new URLSearchParams();
    if (regionId) params.set('regionId', regionId);
    if (typeof isActive === 'boolean') params.set('isActive', String(isActive));
    const query = params.toString();
    return callAdminRoute(`/api/admin/shipping-origins${query ? `?${query}` : ''}`);
}

export function createAdminShippingOrigin({ originId, displayName, regionId }) {
    return callAdminRoute('/api/admin/shipping-origins', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ originId, displayName, regionId }),
    });
}

export function updateAdminShippingOrigin({ originId, displayName, regionId }) {
    const body = {};
    if (displayName !== undefined) body.displayName = displayName;
    if (regionId !== undefined) body.regionId = regionId;
    return callAdminRoute(`/api/admin/shipping-origins/${encodeURIComponent(originId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    });
}

export function setAdminShippingOriginStatus({ originId, isActive }) {
    return callAdminRoute(`/api/admin/shipping-origins/${encodeURIComponent(originId)}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive }),
    });
}

// ── اطلاعات فرستنده و تنظیمات مستقل ارسال (I18 / SHIP-ADMIN-B) ───────────

export function getAdminShippingOrigin({ originId, signal }) {
    return callAdminRoute(`/api/admin/shipping-origins/${encodeURIComponent(originId)}`, { signal });
}

export function updateAdminShippingOriginSenderProfile({ originId, senderProfile }) {
    return callAdminRoute(`/api/admin/shipping-origins/${encodeURIComponent(originId)}/sender-profile`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ senderProfile }),
    });
}

export function getAdminShippingOriginSettings({ originId, signal }) {
    return callAdminRoute(`/api/admin/shipping-origins/${encodeURIComponent(originId)}/settings`, { signal });
}

export function upsertAdminShippingOriginSettings({ originId, payload }) {
    return callAdminRoute(`/api/admin/shipping-origins/${encodeURIComponent(originId)}/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
    });
}

// ── مرجع جغرافیایی استان و شهر از بای‌مانی (I20 / SHIP-ADMIN-CITY) ───────────

export function listAdminGeographyProvinces({ signal } = {}) {
    return callAdminRoute('/api/admin/geography/provinces', { signal });
}

export function listAdminGeographyProvinceCities({ provinceId, signal }) {
    return callAdminRoute(`/api/admin/geography/provinces/${encodeURIComponent(provinceId)}/cities`, { signal });
}
