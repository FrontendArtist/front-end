const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMPTY_UUID = '00000000-0000-0000-0000-000000000000';

export const ALLOWED_REPLACE_TARGET_KEYS = new Set([
    'type',
    'id',
    'quoteVersion',
    'expectedStatus',
    'expectedTopUpRequestId',
    'expectedReservationId',
]);

export const REPLACEABLE_STATUSES = new Set(['Preparing', 'Ready', 'AwaitingTopUp']);

export function isNonEmptyUuid(value) {
    if (typeof value !== 'string') return false;
    const trimmed = value.trim();
    return UUID_REGEX.test(trimmed) && trimmed.toLowerCase() !== EMPTY_UUID;
}

export function normalizeNonEmptyUuid(value) {
    return isNonEmptyUuid(value) ? value.trim() : null;
}

export function isTargetReplaceable(target) {
    if (!target || typeof target !== 'object') return false;
    const status = target.status;
    if (status === 'Finalizing') return false;
    if (!REPLACEABLE_STATUSES.has(status)) return false;
    if (status === 'AwaitingTopUp' && target.topUpStatus === 'Confirmed' && !target.isExceptionalConfirmation) {
        return false;
    }
    return true;
}

export function parseReplaceTarget(raw) {
    if (raw == null) return { value: null };
    if (typeof raw !== 'object' || Array.isArray(raw)) {
        return { error: 'هدف جایگزینی معتبر نیست.' };
    }
    if (Object.keys(raw).some((key) => !ALLOWED_REPLACE_TARGET_KEYS.has(key))) {
        return { error: 'فیلدهای غیرمجاز در هدف جایگزینی پذیرفته نمی‌شود.' };
    }

    const type = raw.type;
    if (type !== 'cart' && type !== 'batch') {
        return { error: 'نوع هدف جایگزینی معتبر نیست.' };
    }
    if (!isNonEmptyUuid(raw.id)) {
        return { error: 'شناسه هدف جایگزینی معتبر نیست.' };
    }
    const id = raw.id.trim();

    let quoteVersion = null;
    if (raw.quoteVersion != null) {
        if (type === 'cart' || !isNonEmptyUuid(raw.quoteVersion)) {
            return { error: 'نسخه پیشنهاد هدف جایگزینی معتبر نیست.' };
        }
        quoteVersion = raw.quoteVersion.trim();
    }

    let expectedReservationId = null;
    if (type === 'cart') {
        if (!isNonEmptyUuid(raw.expectedReservationId)) {
            return { error: 'نسخه رزرو هدف جایگزینی معتبر نیست.' };
        }
        expectedReservationId = raw.expectedReservationId.trim();
    } else if (raw.expectedReservationId != null) {
        return { error: 'نسخه رزرو برای هدف دسته‌ای مجاز نیست.' };
    }

    let expectedStatus = null;
    if (raw.expectedStatus != null) {
        if (typeof raw.expectedStatus !== 'string' || !REPLACEABLE_STATUSES.has(raw.expectedStatus)) {
            return { error: 'وضعیت هدف جایگزینی معتبر نیست.' };
        }
        expectedStatus = raw.expectedStatus;
    }

    let expectedTopUpRequestId = null;
    if (raw.expectedTopUpRequestId != null) {
        if (!isNonEmptyUuid(raw.expectedTopUpRequestId)) {
            return { error: 'شناسه شارژ هدف جایگزینی معتبر نیست.' };
        }
        expectedTopUpRequestId = raw.expectedTopUpRequestId.trim();
    }

    return {
        value: {
            type,
            id,
            ...(type === 'batch' ? { quoteVersion } : { expectedReservationId }),
            ...(expectedStatus ? { expectedStatus } : {}),
            expectedTopUpRequestId,
        },
    };
}

export function buildReplaceTarget(target) {
    if (!target || typeof target !== 'object') return null;
    if (!isTargetReplaceable(target)) return null;

    const isBatch = Boolean(target.batchId);
    const id = isBatch ? target.batchId : target.cartId;
    if (!isNonEmptyUuid(id)) return null;

    if (!isBatch) {
        const expectedReservationId = normalizeNonEmptyUuid(target.reservationId);
        if (!expectedReservationId) return null;
        return {
            type: 'cart',
            id: id.trim(),
            expectedReservationId,
            expectedStatus: target.status,
            expectedTopUpRequestId: normalizeNonEmptyUuid(target.topUpRequestId),
        };
    }

    const quoteVersion = target.quoteVersion == null ? null : normalizeNonEmptyUuid(target.quoteVersion);
    if (target.quoteVersion != null && !quoteVersion) return null;

    return {
        type: 'batch',
        id: id.trim(),
        quoteVersion,
        expectedStatus: target.status,
        expectedTopUpRequestId: normalizeNonEmptyUuid(target.topUpRequestId),
    };
}
