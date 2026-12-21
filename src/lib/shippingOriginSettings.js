/**
 * @file src/lib/shippingOriginSettings.js
 * @description ثابت‌ها، برچسب‌های فارسی، اعتبارسنجی و پارس مشترک تنظیمات ارسال و پروفایل فرستنده (I18 / SHIP-ADMIN-B).
 * منطبق با قرارداد واقعی ByeMoney:
 * - `ShippingOriginSetting` / `UpsertShippingOriginSettingCommand`
 * - `ShippingDispatchCodeRule`
 * - `ShippingSenderProfile` / `ShippingSenderProfileDtoValidator`
 * هیچ مقدار پیش‌فرض تجاری پنهانی در این ماژول اعمال نمی‌شود.
 */

export const MAX_SAFE_WHOLE_AMOUNT = Number.MAX_SAFE_INTEGER; // 9007199254740991
export const MAX_CITY_ID = 2147483647; // int.MaxValue in ByeMoney ShippingSenderProfileDto
export const DISPATCH_CODE_PATTERN = /^[A-Z][A-Z0-9_]{0,31}$/;
export const DISPATCH_CODE_MAX_LENGTH = 32;
export const CUSTOM_CODE_VALUE = '__custom__';

export const AMOUNT_FIELD_KEYS = Object.freeze([
    'fixedAmountInNoor',
    'freeShippingThresholdInNoor',
    'packagingAmountInNoor',
]);

export const SENDER_FIELD_LIMITS = Object.freeze({
    firstName: 100,
    lastName: 100,
    mobileNo: 20,
    telephoneNo: 20,
    companyName: 200,
    nationalCode: 20,
    address: 1000,
    cityName: 100,
    postCode: 20,
});

export const SAMPLE_SENDER_MOBILE = '09120000000';
export const SAMPLE_SENDER_TELEPHONE = '02100000000';
export const SAMPLE_SENDER_ADDRESSES = Object.freeze(['رامسر', 'تبریز']);

export const COST_MODE_OPTIONS = Object.freeze([
    { value: 'Fixed', label: 'نرخ ثابت' },
    { value: 'Postex', label: 'پستکس (استعلام آنلاین)' },
]);

export const PACKAGING_MODE_OPTIONS = Object.freeze([
    { value: 'Manual', label: 'دستی' },
    { value: 'Postex', label: 'پستکس' },
]);

export const COLLECTION_TYPE_OPTIONS = Object.freeze([
    { value: 'pick_up', label: 'جمع‌آوری توسط پیک' },
    { value: 'courier_drop_off', label: 'تحویل توسط خودمان' },
    { value: 'postex_drop_off', label: 'تحویل در دفتر پستی' },
]);

export const COLLECTION_TYPE_VALUES = new Set(COLLECTION_TYPE_OPTIONS.map((item) => item.value));

const COST_MODE_BY_LOWER = Object.freeze(
    Object.fromEntries(COST_MODE_OPTIONS.map((item) => [item.value.toLowerCase(), item.value])),
);
const PACKAGING_MODE_BY_LOWER = Object.freeze(
    Object.fromEntries(PACKAGING_MODE_OPTIONS.map((item) => [item.value.toLowerCase(), item.value])),
);

export const COURIER_LABELS = Object.freeze({
    IR_POST: 'شرکت ملی پست',
    CHAPAR: 'چاپار',
    DEKAPOST: 'دکاپست',
    POSTBAR: 'پست بار',
    POSTEX_EXPRESS: 'پستکس وان (بین‌شهری)',
    COREPOSTING: 'پستکس وان (درون‌شهری و عادی)',
    BAREXPRESS: 'باراکسپرس',
});

export const SERVICE_LABELS = Object.freeze({
    EXPRESS: 'پست پیشتاز',
    PRIORITY: 'پست ویژه',
    POSTEXPRESS: 'پست اکسپرس',
    CHAPAR: 'چاپار',
    POSTBAR_EXPRESS: 'پست بار اکسپرس',
    DGX_GOLD: 'پستکس وان - ویژه - بین شهری',
    DGX_STANDARD: 'پستکس وان - اکسپرس',
    DGX_BUSINESS: 'پستکس وان - سازمانی',
    COREPOSTING_GOLD: 'پستکس وان - ویژه - درون شهری',
    COREPOSTING_CARD: 'پستکس وان - عادی',
    DEKBETCITY: 'دکاپیشرو بین شهری',
    DEKINCITY: 'دکاپیشرو درون شهری',
    DEKBARBETCITY: 'دکابار بین شهری',
    DEKBARINCITY: 'دکابار شهری',
    DEKBACHBETCITY: 'پست بار کیسه‌ای - دکابار (بین شهری)',
    DEKBACHINCITY: 'پست بار کیسه‌ای - دکابار (درون شهری)',
    T2D: 'باراکسپرس (ترمینال به درب)',
    T2T: 'باراکسپرس (ترمینال به ترمینال)',
});

/** نگاشت دقیق سازگاری شرکت‌های حمل شناخته‌شده و سرویس‌های مجاز (مطابق ShippingDispatchCodeRule.cs). */
export const KNOWN_COURIER_SERVICES = Object.freeze({
    IR_POST: Object.freeze(['EXPRESS', 'PRIORITY', 'POSTEXPRESS']),
    CHAPAR: Object.freeze(['CHAPAR']),
    DEKAPOST: Object.freeze([
        'DEKBETCITY',
        'DEKINCITY',
        'DEKBARBETCITY',
        'DEKBARINCITY',
        'DEKBACHBETCITY',
        'DEKBACHINCITY',
    ]),
    POSTBAR: Object.freeze(['POSTBAR_EXPRESS']),
    POSTEX_EXPRESS: Object.freeze(['DGX_GOLD', 'DGX_STANDARD', 'DGX_BUSINESS']),
    COREPOSTING: Object.freeze(['COREPOSTING_GOLD', 'COREPOSTING_CARD']),
    BAREXPRESS: Object.freeze(['T2D', 'T2T']),
});

export function isKnownCourier(courierCode) {
    return Object.prototype.hasOwnProperty.call(KNOWN_COURIER_SERVICES, courierCode);
}

export function normalizeDispatchCode(raw) {
    if (typeof raw !== 'string') return '';
    return raw.trim().toUpperCase();
}

export function isValidDispatchCode(raw) {
    const normalized = normalizeDispatchCode(raw);
    return normalized.length > 0 && normalized.length <= DISPATCH_CODE_MAX_LENGTH && DISPATCH_CODE_PATTERN.test(normalized);
}

export function isCourierServiceCompatible(courierCode, serviceType) {
    const courier = normalizeDispatchCode(courierCode);
    const service = normalizeDispatchCode(serviceType);
    if (!isValidDispatchCode(courier) || !isValidDispatchCode(service)) return false;
    if (!isKnownCourier(courier)) return true;
    return KNOWN_COURIER_SERVICES[courier].includes(service);
}

export function getCourierOptions() {
    return Object.entries(COURIER_LABELS).map(([value, label]) => ({ value, label: `${label} (${value})` }));
}

export function getServiceOptionsForCourier(courierCode) {
    const courier = normalizeDispatchCode(courierCode);
    if (isKnownCourier(courier)) {
        return KNOWN_COURIER_SERVICES[courier].map((value) => ({
            value,
            label: SERVICE_LABELS[value] ? `${SERVICE_LABELS[value]} (${value})` : value,
        }));
    }
    return [];
}

/**
 * تبدیل متن ورودی عدد صحیح غیرمنفی (نور) به عدد امن JS یا null.
 * تفاوت بین خالی (null) و صفر (0) کاملاً حفظ می‌شود.
 * اعداد خارج از محدودهٔ امن JS بدون گردکردن با خطا رد می‌شوند.
 */
export function parseOptionalSafeWholeAmount(raw, { required = false, fieldLabel = 'مبلغ' } = {}) {
    if (raw === null || raw === undefined || (typeof raw === 'string' && raw.trim() === '')) {
        if (required) {
            return { ok: false, error: `${fieldLabel} الزامی است.` };
        }
        return { ok: true, value: null };
    }

    if (typeof raw === 'number') {
        if (!Number.isFinite(raw) || raw < 0 || !Number.isInteger(raw)) {
            return { ok: false, error: `${fieldLabel} باید یک عدد صحیح نامنفی باشد.` };
        }
        if (!Number.isSafeInteger(raw)) {
            return {
                ok: false,
                unsafe: true,
                error: `${fieldLabel} خارج از محدودهٔ امن عددی جاوااسکریپت است و برای جلوگیری از گردشدن قابل ارسال نیست.`,
            };
        }
        return { ok: true, value: raw };
    }

    if (typeof raw !== 'string') {
        return { ok: false, error: `${fieldLabel} باید یک عدد صحیح نامنفی باشد.` };
    }

    const trimmed = raw.trim();
    if (!/^[0-9]+$/.test(trimmed)) {
        return { ok: false, error: `${fieldLabel} باید فقط شامل ارقام صحیح غیرمنفی باشد.` };
    }

    try {
        const big = BigInt(trimmed);
        if (big > BigInt(MAX_SAFE_WHOLE_AMOUNT)) {
            return {
                ok: false,
                unsafe: true,
                error: `${fieldLabel} بزرگ‌تر از محدودهٔ امن عددی جاوااسکریپت (${MAX_SAFE_WHOLE_AMOUNT.toLocaleString('en-US')}) است.`,
            };
        }
        return { ok: true, value: Number(big) };
    } catch {
        return { ok: false, error: `${fieldLabel} نامعتبر است.` };
    }
}

/**
 * تشخیص مقادیر عددی خارج از محدودهٔ امن JS روی متن خام JSON پیش از گردشدن توسط JSON.parse.
 * برای حفظ دقت، رشتهٔ خام مقدار را نیز برمی‌گرداند.
 */
export function parseRawSettingsJson(rawText) {
    const unsafeAmountFields = [];
    const rawAmountValues = {};

    for (const key of AMOUNT_FIELD_KEYS) {
        const match = rawText.match(new RegExp(`"${key}"\\s*:\\s*(-?[0-9]+(?:\\.[0-9]+)?(?:[eE][+-]?[0-9]+)?)`));
        if (!match) continue;
        const token = match[1];
        if (/^[0-9]+$/.test(token)) {
            try {
                if (BigInt(token) > BigInt(MAX_SAFE_WHOLE_AMOUNT)) {
                    unsafeAmountFields.push(key);
                    rawAmountValues[key] = token;
                }
            } catch {
                unsafeAmountFields.push(key);
                rawAmountValues[key] = token;
            }
        } else if (/[eE]/.test(token)) {
            const num = Number(token);
            if (!Number.isSafeInteger(num)) {
                unsafeAmountFields.push(key);
                rawAmountValues[key] = token;
            }
        }
    }

    const parsed = JSON.parse(rawText);
    return {
        parsed,
        unsafeAmountFields,
        rawAmountValues,
    };
}

/**
 * بررسی اینکه عدد خوانده‌شده از API (حتی در fallback وقتی متن خام در دسترس نبود) امن است.
 */
export function detectUnsafeAmountFieldsFromObject(raw) {
    const unsafe = [];
    if (!raw || typeof raw !== 'object') return unsafe;
    for (const key of AMOUNT_FIELD_KEYS) {
        const value = raw[key];
        if (typeof value === 'number' && (!Number.isFinite(value) || !Number.isSafeInteger(value))) {
            unsafe.push(key);
        }
    }
    return unsafe;
}

/**
 * اعتبارسنجی سمت کلاینت/سرور برای تنظیمات ارسال مبدأ (منطبق با UpsertShippingOriginSettingCommandValidator).
 * هیچ فیلد خالی به صفر یا پیش‌فرض تبدیل نمی‌شود.
 */
export function validateAndBuildOriginSettingPayload(input, { strictTypes = false } = {}) {
    const fieldErrors = {};

    const rawCostMode = typeof input?.costMode === 'string' ? input.costMode.trim() : '';
    const costMode = rawCostMode ? (COST_MODE_BY_LOWER[rawCostMode.toLowerCase()] || '') : '';
    if (!rawCostMode) {
        fieldErrors.costMode = 'انتخاب روش محاسبهٔ هزینهٔ ارسال الزامی است.';
    } else if (!costMode) {
        fieldErrors.costMode = 'روش محاسبهٔ هزینهٔ ارسال نامعتبر است.';
    }

    const rawPackagingMode = typeof input?.packagingMode === 'string' ? input.packagingMode.trim() : '';
    const packagingMode = rawPackagingMode ? (PACKAGING_MODE_BY_LOWER[rawPackagingMode.toLowerCase()] || '') : '';
    if (!rawPackagingMode) {
        fieldErrors.packagingMode = 'انتخاب روش بسته‌بندی الزامی است.';
    } else if (!packagingMode) {
        fieldErrors.packagingMode = 'روش بسته‌بندی نامعتبر است.';
    }

    const collectionType = typeof input?.collectionType === 'string' ? input.collectionType.trim() : '';
    if (!collectionType) {
        fieldErrors.collectionType = 'انتخاب روش جمع‌آوری مرسوله الزامی است.';
    } else if (!COLLECTION_TYPE_VALUES.has(collectionType)) {
        fieldErrors.collectionType = 'روش جمع‌آوری مرسوله نامعتبر است.';
    }

    const fixedRaw = input?.fixedAmountInNoor;
    let fixedAmountInNoor = null;
    if (strictTypes && fixedRaw !== null && fixedRaw !== undefined && typeof fixedRaw !== 'number') {
        fieldErrors.fixedAmountInNoor = 'مبلغ ثابت ارسال باید عدد یا null باشد.';
    } else {
        const fixedCheck = parseOptionalSafeWholeAmount(fixedRaw, {
            required: costMode === 'Fixed',
            fieldLabel: 'مبلغ ثابت ارسال',
        });
        if (!fixedCheck.ok) {
            fieldErrors.fixedAmountInNoor = fixedCheck.error;
        } else {
            fixedAmountInNoor = fixedCheck.value;
        }
    }

    const thresholdRaw = input?.freeShippingThresholdInNoor;
    let freeShippingThresholdInNoor = null;
    if (strictTypes && thresholdRaw !== null && thresholdRaw !== undefined && typeof thresholdRaw !== 'number') {
        fieldErrors.freeShippingThresholdInNoor = 'آستانهٔ ارسال رایگان باید عدد یا null باشد.';
    } else {
        const thresholdCheck = parseOptionalSafeWholeAmount(thresholdRaw, {
            required: false,
            fieldLabel: 'آستانهٔ ارسال رایگان',
        });
        if (!thresholdCheck.ok) {
            fieldErrors.freeShippingThresholdInNoor = thresholdCheck.error;
        } else {
            freeShippingThresholdInNoor = thresholdCheck.value;
        }
    }

    const packagingRaw = input?.packagingAmountInNoor;
    let packagingAmountInNoor = null;
    if (strictTypes && typeof packagingRaw !== 'number') {
        fieldErrors.packagingAmountInNoor = 'مبلغ بسته‌بندی باید عدد صحیح نامنفی باشد.';
    } else {
        const packagingCheck = parseOptionalSafeWholeAmount(packagingRaw, {
            required: true,
            fieldLabel: 'مبلغ بسته‌بندی',
        });
        if (!packagingCheck.ok) {
            fieldErrors.packagingAmountInNoor = packagingCheck.error;
        } else {
            packagingAmountInNoor = packagingCheck.value;
        }
    }

    const courierCode = normalizeDispatchCode(input?.courierCode);
    if (!courierCode) {
        fieldErrors.courierCode = 'کد شرکت حمل الزامی است.';
    } else if (!isValidDispatchCode(courierCode)) {
        fieldErrors.courierCode = 'کد شرکت حمل باید با حرف بزرگ انگلیسی شروع شود و فقط شامل حروف بزرگ انگلیسی، عدد و _ باشد (حداکثر ۳۲ کاراکتر).';
    }

    const serviceType = normalizeDispatchCode(input?.serviceType);
    if (!serviceType) {
        fieldErrors.serviceType = 'کد نوع سرویس الزامی است.';
    } else if (!isValidDispatchCode(serviceType)) {
        fieldErrors.serviceType = 'کد نوع سرویس باید با حرف بزرگ انگلیسی شروع شود و فقط شامل حروف بزرگ انگلیسی، عدد و _ باشد (حداکثر ۳۲ کاراکتر).';
    }

    if (
        !fieldErrors.courierCode
        && !fieldErrors.serviceType
        && !isCourierServiceCompatible(courierCode, serviceType)
    ) {
        fieldErrors.serviceType = `سرویس «${serviceType}» با شرکت حمل «${courierCode}» سازگار نیست.`;
    }

    if (Object.keys(fieldErrors).length > 0) {
        return { ok: false, fieldErrors, error: Object.values(fieldErrors)[0] };
    }

    return {
        ok: true,
        payload: {
            costMode,
            fixedAmountInNoor,
            freeShippingThresholdInNoor,
            packagingMode,
            packagingAmountInNoor,
            collectionType,
            courierCode,
            serviceType,
        },
    };
}

/**
 * تشخیص اولیهٔ پروفایل نمونه (مطابق ShippingSenderProfile.IsSample).
 * تصمیم نهایی با سرور ByeMoney است.
 */
export function isSampleSenderProfileData(profile) {
    if (!profile || typeof profile !== 'object') return false;
    const mobileNo = String(profile.mobileNo ?? '').trim();
    const telephoneNo = String(profile.telephoneNo ?? '').trim();
    const address = String(profile.address ?? '').trim();
    const cityName = String(profile.cityName ?? '').trim();
    return (
        mobileNo === SAMPLE_SENDER_MOBILE
        || telephoneNo === SAMPLE_SENDER_TELEPHONE
        || (Boolean(address) && (SAMPLE_SENDER_ADDRESSES.includes(address) || (Boolean(cityName) && address === cityName)))
    );
}

function validateRequiredText(value, maxLength, label) {
    const trimmed = typeof value === 'string' ? value.trim() : '';
    if (!trimmed) return { ok: false, error: `${label} الزامی است.` };
    if (trimmed.length > maxLength) return { ok: false, error: `${label} نباید بیش از ${maxLength} کاراکتر باشد.` };
    return { ok: true, value: trimmed };
}

function validateOptionalText(value, maxLength, label) {
    if (value === null || value === undefined) return { ok: true, value: null };
    if (typeof value !== 'string') return { ok: false, error: `${label} باید متن باشد.` };
    const trimmed = value.trim();
    if (!trimmed) return { ok: true, value: null };
    if (trimmed.length > maxLength) return { ok: false, error: `${label} نباید بیش از ${maxLength} کاراکتر باشد.` };
    return { ok: true, value: trimmed };
}

function parseOptionalCoordinate(raw, { min, max, label, strictTypes }) {
    if (raw === null || raw === undefined || (typeof raw === 'string' && raw.trim() === '')) {
        return { ok: true, value: null };
    }
    if (strictTypes && typeof raw !== 'number') {
        return { ok: false, error: `${label} باید عدد باشد.` };
    }
    const num = typeof raw === 'number' ? raw : Number(String(raw).trim());
    if (!Number.isFinite(num) || num < min || num > max) {
        return { ok: false, error: `${label} باید عددی بین ${min} تا ${max} باشد.` };
    }
    return { ok: true, value: num };
}

/**
 * اعتبارسنجی و ساخت بدنهٔ مجاز برای `PUT /api/admin/shipping-origins/{originId}/sender-profile`.
 * مقدار `null` برای پاک‌کردن پروفایل مجاز است (مبدأ فعال در سرور با 409 رد می‌شود).
 */
export function validateAndBuildSenderProfilePayload(input, { strictTypes = false } = {}) {
    if (input === null) {
        return { ok: true, payload: null };
    }

    if (!input || typeof input !== 'object' || Array.isArray(input)) {
        return { ok: false, fieldErrors: {}, error: 'اطلاعات فرستنده نامعتبر است.' };
    }

    const fieldErrors = {};
    const firstName = validateRequiredText(input.firstName, SENDER_FIELD_LIMITS.firstName, 'نام');
    const lastName = validateRequiredText(input.lastName, SENDER_FIELD_LIMITS.lastName, 'نام خانوادگی');
    const mobileNo = validateRequiredText(input.mobileNo, SENDER_FIELD_LIMITS.mobileNo, 'شماره موبایل');
    const telephoneNo = validateRequiredText(input.telephoneNo, SENDER_FIELD_LIMITS.telephoneNo, 'تلفن ثابت');
    const companyName = validateOptionalText(input.companyName, SENDER_FIELD_LIMITS.companyName, 'نام شرکت');
    const nationalCode = validateOptionalText(input.nationalCode, SENDER_FIELD_LIMITS.nationalCode, 'کد ملی');
    const address = validateRequiredText(input.address, SENDER_FIELD_LIMITS.address, 'نشانی');
    const cityName = validateRequiredText(input.cityName, SENDER_FIELD_LIMITS.cityName, 'نام شهر');
    const postCode = validateOptionalText(input.postCode, SENDER_FIELD_LIMITS.postCode, 'کد پستی');

    if (!firstName.ok) fieldErrors.firstName = firstName.error;
    if (!lastName.ok) fieldErrors.lastName = lastName.error;
    if (!mobileNo.ok) fieldErrors.mobileNo = mobileNo.error;
    if (!telephoneNo.ok) fieldErrors.telephoneNo = telephoneNo.error;
    if (!companyName.ok) fieldErrors.companyName = companyName.error;
    if (!nationalCode.ok) fieldErrors.nationalCode = nationalCode.error;
    if (!address.ok) fieldErrors.address = address.error;
    if (!cityName.ok) fieldErrors.cityName = cityName.error;
    if (!postCode.ok) fieldErrors.postCode = postCode.error;

    let cityId = null;
    const rawCityId = input.cityId;
    if (strictTypes && typeof rawCityId !== 'number') {
        fieldErrors.cityId = 'شناسهٔ شهر باید عدد صحیح مثبت باشد.';
    } else if (rawCityId === null || rawCityId === undefined || (typeof rawCityId === 'string' && rawCityId.trim() === '')) {
        fieldErrors.cityId = 'شناسهٔ شهر الزامی است.';
    } else if (typeof rawCityId === 'number') {
        if (!Number.isSafeInteger(rawCityId) || rawCityId < 1 || rawCityId > MAX_CITY_ID) {
            fieldErrors.cityId = `شناسهٔ شهر باید عدد صحیح بین ۱ تا ${MAX_CITY_ID.toLocaleString('en-US')} باشد.`;
        } else {
            cityId = rawCityId;
        }
    } else if (typeof rawCityId === 'string' && /^[0-9]+$/.test(rawCityId.trim())) {
        try {
            const big = BigInt(rawCityId.trim());
            if (big < 1n || big > BigInt(MAX_CITY_ID)) {
                fieldErrors.cityId = `شناسهٔ شهر باید عدد صحیح بین ۱ تا ${MAX_CITY_ID.toLocaleString('en-US')} باشد.`;
            } else {
                cityId = Number(big);
            }
        } catch {
            fieldErrors.cityId = 'شناسهٔ شهر نامعتبر است.';
        }
    } else {
        fieldErrors.cityId = `شناسهٔ شهر باید عدد صحیح بین ۱ تا ${MAX_CITY_ID.toLocaleString('en-US')} باشد.`;
    }

    const latCheck = parseOptionalCoordinate(input.lat, {
        min: -90,
        max: 90,
        label: 'عرض جغرافیایی (Lat)',
        strictTypes,
    });
    const lonCheck = parseOptionalCoordinate(input.lon, {
        min: -180,
        max: 180,
        label: 'طول جغرافیایی (Lon)',
        strictTypes,
    });

    if (!latCheck.ok) fieldErrors.lat = latCheck.error;
    if (!lonCheck.ok) fieldErrors.lon = lonCheck.error;

    if (latCheck.ok && lonCheck.ok && ((latCheck.value === null) !== (lonCheck.value === null))) {
        const pairError = 'عرض و طول جغرافیایی باید هر دو با هم ثبت یا هر دو خالی باشند.';
        fieldErrors.lat = pairError;
        fieldErrors.lon = pairError;
    }

    if (Object.keys(fieldErrors).length > 0) {
        return { ok: false, fieldErrors, error: Object.values(fieldErrors)[0] };
    }

    return {
        ok: true,
        payload: {
            firstName: firstName.value,
            lastName: lastName.value,
            mobileNo: mobileNo.value,
            telephoneNo: telephoneNo.value,
            companyName: companyName.value,
            nationalCode: nationalCode.value,
            address: address.value,
            cityId,
            cityName: cityName.value,
            postCode: postCode.value,
            lat: latCheck.value,
            lon: lonCheck.value,
        },
    };
}
