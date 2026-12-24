/**
 * @file src/lib/courseDeduplication.js
 * @description ابزار خالص و مشترک برای یکتاسازی دوره‌های Strapi بر اساس documentId
 * با اولویت نسخهٔ Published و تفکیک میان publishedAt برابر null و نبود این فیلد.
 */

function getCourseAttrs(course) {
    return course?.attributes && typeof course.attributes === 'object'
        ? course.attributes
        : course;
}

/**
 * استخراج publishedAt با حفظ تفاوت بین null (Draft صریح) و undefined (نبود فیلد در پاسخ).
 * @returns {{ hasField: boolean, value: unknown }}
 */
export function readCoursePublishedAt(course) {
    if (!course || typeof course !== 'object') {
        return { hasField: false, value: undefined };
    }
    if (Object.prototype.hasOwnProperty.call(course, 'publishedAt')) {
        return { hasField: true, value: course.publishedAt };
    }
    const attrs = course.attributes;
    if (attrs && typeof attrs === 'object' && Object.prototype.hasOwnProperty.call(attrs, 'publishedAt')) {
        return { hasField: true, value: attrs.publishedAt };
    }
    return { hasField: false, value: undefined };
}

/**
 * آیا دوره به‌صورت صریح Draft / منتشرنشده است؟
 * نبود فیلد publishedAt هرگز Draft تلقی نمی‌شود.
 */
export function isCourseDraft(course) {
    const { hasField, value } = readCoursePublishedAt(course);
    if (!hasField || value === undefined) return false;
    return value === null || value === '' || value === false;
}

/**
 * آیا دوره به‌صورت صریح Published است؟
 */
export function isCoursePublished(course) {
    const { hasField, value } = readCoursePublishedAt(course);
    if (!hasField) return false;
    return value !== null && value !== undefined && value !== '' && value !== false;
}

/**
 * رتبهٔ انتخاب هنگام ادغام دو ردیف از یک دورهٔ منطقی:
 * 2 = Published صریح، 1 = وضعیت نامشخص (نبود فیلد publishedAt)، 0 = Draft صریح.
 */
function getPublicationRank(course) {
    if (isCoursePublished(course)) return 2;
    if (isCourseDraft(course)) return 0;
    return 1;
}

function getNumericCourseId(course) {
    const raw = course?.id;
    if (raw === null || raw === undefined || raw === '') return null;
    const num = Number(raw);
    return Number.isFinite(num) ? num : null;
}

/**
 * کلید یکتاسازی دوره: اول documentId، سپس id به‌عنوان fallback.
 * عنوان و slug هرگز برای ادغام استفاده نمی‌شوند.
 */
export function getCourseDedupeKey(course) {
    if (!course || typeof course !== 'object') return null;
    const attrs = getCourseAttrs(course);
    const rawDocId = course.documentId ?? attrs?.documentId;
    if (typeof rawDocId === 'string' && rawDocId.trim() !== '') {
        return `doc:${rawDocId.trim()}`;
    }
    const rawId = course.id ?? attrs?.id;
    if (rawId !== null && rawId !== undefined && String(rawId).trim() !== '') {
        return `id:${String(rawId).trim()}`;
    }
    return null;
}

function shouldReplace(existing, candidate) {
    const existingRank = getPublicationRank(existing);
    const candidateRank = getPublicationRank(candidate);
    if (candidateRank !== existingRank) {
        return candidateRank > existingRank;
    }
    const existingId = getNumericCourseId(existing);
    const candidateId = getNumericCourseId(candidate);
    if (existingId !== null && candidateId !== null && candidateId !== existingId) {
        return candidateId > existingId;
    }
    return false;
}

/**
 * یکتاسازی لیست دوره‌های برگشتی از Strapi (مثل user.courses).
 * - در صورت وجود همزمان Draft و Published برای یک documentId، همیشه Published انتخاب می‌شود (مستقل از ترتیب).
 * - دو دورهٔ متفاوت با title یا slug یکسان ادغام نمی‌شوند.
 * - اگر excludeDrafts برابر true باشد، ردیف‌هایی که publishedAt صریحاً null دارند حذف می‌شوند،
 *   اما ردیف‌هایی که فیلد publishedAt را ندارند حفظ می‌شوند.
 *
 * @param {Array} courses
 * @param {{ excludeDrafts?: boolean }} [options]
 * @returns {Array}
 */
export function dedupeCourses(courses, { excludeDrafts = false } = {}) {
    if (!Array.isArray(courses) || courses.length === 0) {
        return [];
    }

    const result = [];
    const indexByKey = new Map();

    for (const item of courses) {
        if (!item || typeof item !== 'object') continue;

        const key = getCourseDedupeKey(item);
        if (!key) {
            if (!excludeDrafts || !isCourseDraft(item)) {
                result.push(item);
            }
            continue;
        }

        const existingIndex = indexByKey.get(key);
        if (existingIndex === undefined) {
            indexByKey.set(key, result.length);
            result.push(item);
            continue;
        }

        if (shouldReplace(result[existingIndex], item)) {
            result[existingIndex] = item;
        }
    }

    if (!excludeDrafts) {
        return result;
    }

    return result.filter((course) => !isCourseDraft(course));
}
