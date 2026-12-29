/**
 * @file src/lib/byeMoneyShipping.js
 * @description فراخوانی سروری بای‌مانی برای مدیریت مناطق و مبدأهای ارسال (I18 / SHIP-ADMIN-A).
 * فقط از routeهای سروری Next صدا زده می‌شود؛ JWT ادمین از نشست سروری می‌آید (BND-07).
 * جزئیات حساس `senderProfile` عمداً حذف می‌شوند و به مرورگر ارسال نمی‌شوند.
 */

import { BYEMONEY_API_URL } from './byeMoneySync.js';
import {
    detectUnsafeAmountFieldsFromObject,
    isNonEmptyUuid,
    parseRawSettingsJson,
    validateAndBuildOriginSettingPayload,
    validateAndBuildSenderProfilePayload,
} from './shippingOriginSettings.js';

const NETWORK_ERROR = 'خطا در برقراری ارتباط با سامانه مالی.';
const TIMEOUT_ERROR = 'مهلت زمانی پاسخ سامانه مالی به پایان رسید. لطفاً دوباره تلاش کنید.';
const BYEMONEY_SHIPPING_TIMEOUT_MS = 15000;
const REGIONS_BASE = `${BYEMONEY_API_URL}/api/admin/shipping-regions`;
const ORIGINS_BASE = `${BYEMONEY_API_URL}/api/admin/shipping-origins`;
const GEOGRAPHY_PROVINCES_BASE = `${BYEMONEY_API_URL}/api/admin/geography/provinces`;

/** فقط فیلدهای مورد نیاز منطقهٔ ارسال به مرورگر می‌رسند. */
export function pickAdminShippingRegion(raw) {
    if (!raw || typeof raw !== 'object') return null;
    return {
        id: raw.id,
        code: raw.code,
        displayName: raw.displayName,
        isActive: Boolean(raw.isActive),
        originCount: Number(raw.originCount ?? 0),
        activeOriginCount: Number(raw.activeOriginCount ?? 0),
        createdAtUtc: raw.createdAtUtc ?? null,
        updatedAtUtc: raw.updatedAtUtc ?? null,
    };
}

/**
 * فقط فیلدهای مجاز مبدأ ارسال به مرورگر می‌رسند.
 * `senderProfile` عمداً حذف می‌شود و پرچم‌های آمادگی بدون بازسازی از بای‌مانی منتقل می‌شوند.
 */
export function pickAdminShippingOrigin(raw) {
    if (!raw || typeof raw !== 'object') return null;
    return {
        id: raw.id,
        originId: raw.originId,
        sellerId: raw.sellerId ?? null,
        displayName: raw.displayName,
        regionId: raw.regionId,
        regionCode: raw.regionCode,
        regionDisplayName: raw.regionDisplayName,
        regionIsActive: Boolean(raw.regionIsActive),
        isActive: Boolean(raw.isActive),
        hasSenderProfile: Boolean(raw.hasSenderProfile),
        isSampleSenderProfile: Boolean(raw.isSampleSenderProfile),
        hasPickupCoordinates: Boolean(raw.hasPickupCoordinates),
        hasSettings: Boolean(raw.hasSettings),
        isOperational: Boolean(raw.isOperational),
        ...(typeof raw.catalogSyncSucceeded === 'boolean' ? { catalogSyncSucceeded: raw.catalogSyncSucceeded } : {}),
        createdAtUtc: raw.createdAtUtc ?? null,
        updatedAtUtc: raw.updatedAtUtc ?? null,
    };
}

async function readError(response) {
    const json = await response.json().catch(() => ({}));
    const errorCode =
        typeof json?.errorCode === 'string'
            ? json.errorCode
            : typeof json?.code === 'string'
                ? json.code
                : undefined;

    let error = typeof json?.message === 'string' ? json.message.trim() : '';
    if (!error && typeof json?.error === 'string') error = json.error.trim();
    if (!error && json?.errors && typeof json.errors === 'object') {
        const messages = Array.isArray(json.errors)
            ? json.errors
                .map((item) => {
                    if (typeof item === 'string') return item;
                    if (item && typeof item === 'object') {
                        return item.message || item.errorMessage || item.description || '';
                    }
                    return '';
                })
                .filter(Boolean)
            : Object.values(json.errors)
                .flat()
                .filter((value) => typeof value === 'string' && value.trim());
        error = messages.join(' - ');
    }

    if (!error && response.status === 401) {
        error = 'نشست کاربری نامعتبر است. لطفاً مجدداً وارد شوید.';
    } else if (!error && response.status === 403) {
        error = 'شما مجوز انجام این عملیات را ندارید.';
    } else if (!error && response.status === 404) {
        error = 'مورد درخواستی یافت نشد.';
    } else if (!error && response.status === 409) {
        error = 'تعارض در وضعیت اطلاعات رخ داد. لطفاً اطلاعات را بازخوانی کنید.';
    }

    return {
        success: false,
        status: response.status,
        ...(errorCode ? { code: errorCode, errorCode } : {}),
        error: error || `درخواست ناموفق بود (کد خطا: ${response.status}).`,
    };
}

/**
 * فقط فیلدهای مجاز پروفایل فرستنده برای نمایش/ویرایش در پنل مدیریت عبور داده می‌شوند.
 * مقدار null/0 برای lat و lon عیناً حفظ می‌شود.
 */
export function pickAdminShippingSenderProfile(raw) {
    if (!raw || typeof raw !== 'object') return null;
    return {
        firstName: typeof raw.firstName === 'string' ? raw.firstName : '',
        lastName: typeof raw.lastName === 'string' ? raw.lastName : '',
        mobileNo: typeof raw.mobileNo === 'string' ? raw.mobileNo : '',
        telephoneNo: typeof raw.telephoneNo === 'string' ? raw.telephoneNo : '',
        companyName: typeof raw.companyName === 'string' ? raw.companyName : null,
        nationalCode: typeof raw.nationalCode === 'string' ? raw.nationalCode : null,
        address: typeof raw.address === 'string' ? raw.address : '',
        cityId: raw.cityId ?? null,
        cityName: typeof raw.cityName === 'string' ? raw.cityName : '',
        internalCityId: typeof raw.internalCityId === 'string' ? raw.internalCityId : null,
        provinceId: typeof raw.provinceId === 'string' ? raw.provinceId : null,
        provinceName: typeof raw.provinceName === 'string' ? raw.provinceName : null,
        cityMatchStatus: typeof raw.cityMatchStatus === 'string' ? raw.cityMatchStatus : 'Unmapped',
        postCode: typeof raw.postCode === 'string' ? raw.postCode : null,
        lat: typeof raw.lat === 'number' && Number.isFinite(raw.lat) ? raw.lat : null,
        lon: typeof raw.lon === 'number' && Number.isFinite(raw.lon) ? raw.lon : null,
    };
}

/**
 * جزئیات کامل یک مبدأ ارسال همراه با `senderProfile` (صرفاً برای endpoint تک‌مبدأ).
 */
export function pickAdminShippingOriginDetail(raw) {
    const base = pickAdminShippingOrigin(raw);
    if (!base) return null;
    return {
        ...base,
        senderProfile: pickAdminShippingSenderProfile(raw.senderProfile),
    };
}

/**
 * تنظیمات مستقل ارسال یک مبدأ با حفظ دقیق تفاوت null و 0.
 * در صورت خارج بودن هر یک از مبالغ از محدودهٔ امن جاوااسکریپت، هشدار `unsafeAmountFields` ثبت می‌شود.
 */
export function pickAdminShippingOriginSetting(raw, { unsafeAmountFields = [], rawAmountValues = {} } = {}) {
    if (!raw || typeof raw !== 'object') return null;
    const detectedUnsafe = new Set([
        ...unsafeAmountFields,
        ...detectUnsafeAmountFieldsFromObject(raw),
    ]);

    return {
        originEntityId: raw.originEntityId ?? null,
        originId: raw.originId ?? '',
        costMode: typeof raw.costMode === 'string' ? raw.costMode : '',
        fixedAmountInNoor: raw.fixedAmountInNoor === null || raw.fixedAmountInNoor === undefined
            ? null
            : raw.fixedAmountInNoor,
        freeShippingThresholdInNoor: raw.freeShippingThresholdInNoor === null || raw.freeShippingThresholdInNoor === undefined
            ? null
            : raw.freeShippingThresholdInNoor,
        packagingMode: typeof raw.packagingMode === 'string' ? raw.packagingMode : '',
        packagingAmountInNoor: raw.packagingAmountInNoor === null || raw.packagingAmountInNoor === undefined
            ? null
            : raw.packagingAmountInNoor,
        collectionType: typeof raw.collectionType === 'string' ? raw.collectionType : '',
        courierCode: typeof raw.courierCode === 'string' ? raw.courierCode : '',
        serviceType: typeof raw.serviceType === 'string' ? raw.serviceType : '',
        createdAtUtc: raw.createdAtUtc ?? null,
        updatedAtUtc: raw.updatedAtUtc ?? null,
        ...(detectedUnsafe.size > 0
            ? {
                unsafeAmountFields: Array.from(detectedUnsafe),
                rawAmountValues,
            }
            : {}),
    };
}

async function requestJson(
    url,
    { jwt, method = 'GET', body, transform, safeSettingsJson = false, timeoutMs = BYEMONEY_SHIPPING_TIMEOUT_MS },
) {
    if (!jwt) {
        return {
            success: false,
            unauthorized: true,
            status: 401,
            error: 'نشست کاربری نامعتبر است. لطفاً مجدداً وارد شوید.',
        };
    }

    const controller = new AbortController();
    let timedOut = false;
    const timeoutId = setTimeout(() => {
        timedOut = true;
        controller.abort();
    }, timeoutMs);

    const headers = { Authorization: `Bearer ${jwt}` };
    const init = { method, headers, cache: 'no-store', signal: controller.signal };
    if (body !== undefined) {
        headers['Content-Type'] = 'application/json';
        init.body = JSON.stringify(body);
    }

    try {
        const response = await fetch(url, init);
        if (!response.ok) return await readError(response);

        if (response.status === 204) {
            return { success: true, data: null };
        }

        let json;
        let settingsMeta;
        if (safeSettingsJson && typeof response.text === 'function') {
            const rawText = await response.text();
            const parsedResult = parseRawSettingsJson(rawText);
            json = parsedResult.parsed;
            settingsMeta = {
                unsafeAmountFields: parsedResult.unsafeAmountFields,
                rawAmountValues: parsedResult.rawAmountValues,
            };
        } else {
            json = await response.json();
        }

        return {
            success: true,
            data: transform ? transform(json, settingsMeta) : json,
        };
    } catch (err) {
        const isTimeout = timedOut || err?.name === 'TimeoutError' || err?.code === 23;
        // جزئیات پاسخ یا داده‌های فرستنده عمداً لاگ نمی‌شوند.
        console.error('[ByeMoney shipping]:', isTimeout ? 'timeout' : (err?.message || 'network_error'));
        return { success: false, error: isTimeout ? TIMEOUT_ERROR : NETWORK_ERROR };
    } finally {
        clearTimeout(timeoutId);
    }
}

export function listShippingRegionsWithByeMoney({ jwt }) {
    return requestJson(REGIONS_BASE, {
        jwt,
        transform: (data) => (Array.isArray(data) ? data.map(pickAdminShippingRegion).filter(Boolean) : []),
    });
}

export function createShippingRegionWithByeMoney({ jwt, payload }) {
    const body = {
        code: typeof payload?.code === 'string' ? payload.code.trim() : '',
        displayName: typeof payload?.displayName === 'string' ? payload.displayName.trim() : '',
        isActive: Boolean(payload?.isActive),
    };

    return requestJson(REGIONS_BASE, {
        jwt,
        method: 'POST',
        body,
        transform: pickAdminShippingRegion,
    });
}

export function updateShippingRegionWithByeMoney({ jwt, regionId, payload }) {
    const body = {};
    if (typeof payload?.displayName === 'string') body.displayName = payload.displayName.trim();
    if (typeof payload?.isActive === 'boolean') body.isActive = payload.isActive;

    return requestJson(`${REGIONS_BASE}/${encodeURIComponent(regionId)}`, {
        jwt,
        method: 'PUT',
        body,
        transform: pickAdminShippingRegion,
    });
}

export function listShippingOriginsWithByeMoney({ jwt, regionId, isActive } = {}) {
    const params = new URLSearchParams();
    if (regionId) params.set('regionId', String(regionId));
    if (typeof isActive === 'boolean') params.set('isActive', String(isActive));
    const query = params.toString();

    return requestJson(`${ORIGINS_BASE}${query ? `?${query}` : ''}`, {
        jwt,
        transform: (data) => (Array.isArray(data) ? data.map(pickAdminShippingOrigin).filter(Boolean) : []),
    });
}

/**
 * ایجاد مبدأ ارسال در مرحلهٔ A همواره به‌صورت غیرفعال (`isActive: false`) و بدون `senderProfile` انجام می‌شود.
 */
export function createShippingOriginWithByeMoney({ jwt, payload }) {
    const body = {
        originId: typeof payload?.originId === 'string' ? payload.originId.trim() : '',
        displayName: typeof payload?.displayName === 'string' ? payload.displayName.trim() : '',
        regionId: typeof payload?.regionId === 'string' ? payload.regionId.trim() : '',
        isActive: false,
    };

    return requestJson(ORIGINS_BASE, {
        jwt,
        method: 'POST',
        body,
        transform: pickAdminShippingOrigin,
    });
}

export function updateShippingOriginWithByeMoney({ jwt, originId, payload }) {
    const body = {};
    if (typeof payload?.displayName === 'string') body.displayName = payload.displayName.trim();
    if (typeof payload?.regionId === 'string') body.regionId = payload.regionId.trim();

    return requestJson(`${ORIGINS_BASE}/${encodeURIComponent(originId)}`, {
        jwt,
        method: 'PUT',
        body,
        transform: pickAdminShippingOrigin,
    });
}

export function setShippingOriginStatusWithByeMoney({ jwt, originId, isActive }) {
    return requestJson(`${ORIGINS_BASE}/${encodeURIComponent(originId)}/status`, {
        jwt,
        method: 'PUT',
        body: { isActive: Boolean(isActive) },
        transform: pickAdminShippingOrigin,
    });
}

export function getShippingOriginWithByeMoney({ jwt, originId }) {
    return requestJson(`${ORIGINS_BASE}/${encodeURIComponent(originId)}`, {
        jwt,
        transform: pickAdminShippingOriginDetail,
    });
}

export function updateShippingOriginSenderProfileWithByeMoney({ jwt, originId, senderProfile }) {
    const check = validateAndBuildSenderProfilePayload(senderProfile, { strictTypes: true });
    if (!check.ok) {
        return Promise.resolve({
            success: false,
            status: 400,
            error: check.error,
            fieldErrors: check.fieldErrors,
        });
    }

    return requestJson(`${ORIGINS_BASE}/${encodeURIComponent(originId)}/sender-profile`, {
        jwt,
        method: 'PUT',
        body: { senderProfile: check.payload },
        transform: pickAdminShippingOriginDetail,
    });
}

export function getShippingOriginSettingsWithByeMoney({ jwt, originId }) {
    return requestJson(`${ORIGINS_BASE}/${encodeURIComponent(originId)}/settings`, {
        jwt,
        safeSettingsJson: true,
        transform: (data, meta) => pickAdminShippingOriginSetting(data, meta),
    });
}

export function upsertShippingOriginSettingsWithByeMoney({ jwt, originId, payload }) {
    const check = validateAndBuildOriginSettingPayload(payload, { strictTypes: true });
    if (!check.ok) {
        return Promise.resolve({
            success: false,
            status: 400,
            error: check.error,
            fieldErrors: check.fieldErrors,
        });
    }

    return requestJson(`${ORIGINS_BASE}/${encodeURIComponent(originId)}/settings`, {
        jwt,
        method: 'PUT',
        body: check.payload,
        safeSettingsJson: true,
        transform: (data, meta) => pickAdminShippingOriginSetting(data, meta),
    });
}

export function pickGeographyProvince(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (typeof raw.id !== 'string' || !raw.id.trim()) return null;
    return {
        id: raw.id,
        postexCode: Number(raw.postexCode ?? 0),
        name: typeof raw.name === 'string' ? raw.name : '',
    };
}

export function pickGeographyCity(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (typeof raw.id !== 'string' || !raw.id.trim()) return null;
    return {
        id: raw.id,
        provinceId: typeof raw.provinceId === 'string' ? raw.provinceId : '',
        provincePostexCode: Number(raw.provincePostexCode ?? 0),
        postexCode: Number(raw.postexCode ?? 0),
        name: typeof raw.name === 'string' ? raw.name : '',
    };
}

export function listGeographyProvincesWithByeMoney({ jwt }) {
    return requestJson(GEOGRAPHY_PROVINCES_BASE, {
        jwt,
        transform: (data) => (Array.isArray(data) ? data.map(pickGeographyProvince).filter(Boolean) : []),
    });
}

export function listGeographyProvinceCitiesWithByeMoney({ jwt, provinceId }) {
    const normalized = typeof provinceId === 'string' ? provinceId.trim() : '';
    if (!isNonEmptyUuid(normalized)) {
        return Promise.resolve({
            success: false,
            status: 400,
            error: 'شناسهٔ استان نامعتبر است.',
        });
    }
    return requestJson(`${GEOGRAPHY_PROVINCES_BASE}/${encodeURIComponent(normalized)}/cities`, {
        jwt,
        transform: (data) => (Array.isArray(data) ? data.map(pickGeographyCity).filter(Boolean) : []),
    });
}

// ── مسئولان منطقهٔ ارسال (REGION-04) ───────────────────────────────────────

export function pickShippingRegionOperator(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (typeof raw.userId !== 'string' || !raw.userId.trim()) return null;
    return {
        regionId: typeof raw.regionId === 'string' ? raw.regionId : '',
        userId: raw.userId,
        externalUserId: typeof raw.externalUserId === 'string' ? raw.externalUserId : '',
        displayName: typeof raw.displayName === 'string' ? raw.displayName : null,
        phone: typeof raw.phone === 'string' ? raw.phone : null,
        isActive: Boolean(raw.isActive),
        assignedAtUtc: raw.assignedAtUtc ?? null,
    };
}

export function pickShippingRegionOperatorCandidate(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (typeof raw.userId !== 'string' || !raw.userId.trim()) return null;
    return {
        userId: raw.userId,
        externalUserId: typeof raw.externalUserId === 'string' ? raw.externalUserId : '',
        displayName: typeof raw.displayName === 'string' ? raw.displayName : null,
        phone: typeof raw.phone === 'string' ? raw.phone : null,
        roles: Array.isArray(raw.roles) ? raw.roles.filter((r) => typeof r === 'string') : [],
    };
}

export function listShippingRegionOperatorsWithByeMoney({ jwt, regionId }) {
    const normalized = typeof regionId === 'string' ? regionId.trim() : '';
    if (!isNonEmptyUuid(normalized)) {
        return Promise.resolve({
            success: false,
            status: 400,
            error: 'شناسهٔ منطقه نامعتبر است.',
        });
    }
    return requestJson(`${REGIONS_BASE}/${encodeURIComponent(normalized)}/operators`, {
        jwt,
        transform: (data) => (Array.isArray(data) ? data.map(pickShippingRegionOperator).filter(Boolean) : []),
    });
}

export function listShippingRegionOperatorCandidatesWithByeMoney({ jwt, search = '' }) {
    const query = typeof search === 'string' && search.trim()
        ? `?search=${encodeURIComponent(search.trim())}`
        : '';
    return requestJson(`${REGIONS_BASE}/operator-candidates${query}`, {
        jwt,
        transform: (data) => (Array.isArray(data) ? data.map(pickShippingRegionOperatorCandidate).filter(Boolean) : []),
    });
}

export function assignShippingRegionOperatorWithByeMoney({ jwt, regionId, userId }) {
    const normalizedRegionId = typeof regionId === 'string' ? regionId.trim() : '';
    const normalizedUserId = typeof userId === 'string' ? userId.trim() : '';
    if (!isNonEmptyUuid(normalizedRegionId) || !isNonEmptyUuid(normalizedUserId)) {
        return Promise.resolve({
            success: false,
            status: 400,
            error: 'شناسهٔ منطقه یا کاربر نامعتبر است.',
        });
    }
    return requestJson(`${REGIONS_BASE}/${encodeURIComponent(normalizedRegionId)}/operators`, {
        jwt,
        method: 'POST',
        body: { userId: normalizedUserId },
        transform: pickShippingRegionOperator,
    });
}

export function removeShippingRegionOperatorWithByeMoney({ jwt, regionId, userId }) {
    const normalizedRegionId = typeof regionId === 'string' ? regionId.trim() : '';
    const normalizedUserId = typeof userId === 'string' ? userId.trim() : '';
    if (!isNonEmptyUuid(normalizedRegionId) || !isNonEmptyUuid(normalizedUserId)) {
        return Promise.resolve({
            success: false,
            status: 400,
            error: 'شناسهٔ منطقه یا کاربر نامعتبر است.',
        });
    }
    return requestJson(
        `${REGIONS_BASE}/${encodeURIComponent(normalizedRegionId)}/operators/${encodeURIComponent(normalizedUserId)}`,
        {
            jwt,
            method: 'DELETE',
        },
    );
}
