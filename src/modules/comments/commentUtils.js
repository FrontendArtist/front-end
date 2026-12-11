const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

/**
 * Convert ASCII digits (0-9) in a value to Persian digits (۰-۹).
 * @param {string|number|null|undefined} value
 * @returns {string}
 */
export function toPersianDigits(value) {
    if (value === null || value === undefined) return '';
    return String(value).replace(/\d/g, (d) => PERSIAN_DIGITS[Number(d)]);
}

/**
 * Compute average rating and rated count strictly from top-level comments.
 * Replies are excluded so admin/follow-up replies never skew the product rating.
 * @param {Array} comments
 * @returns {{ avg: string, count: number }}
 */
export function calculateRatingStats(comments) {
    if (!Array.isArray(comments) || comments.length === 0) {
        return { avg: '0', count: 0 };
    }

    let totalRating = 0;
    let ratedCount = 0;

    for (const item of comments) {
        const numericRating = Number(item?.rating);
        if (Number.isFinite(numericRating) && numericRating > 0) {
            totalRating += numericRating;
            ratedCount += 1;
        }
    }

    return {
        avg: ratedCount > 0 ? (totalRating / ratedCount).toFixed(1) : '0',
        count: ratedCount,
    };
}

/**
 * Count top-level comments and nested replies separately.
 * @param {Array} comments
 * @returns {{ rootCount: number, repliesCount: number, totalCount: number }}
 */
export function countCommentsAndReplies(comments) {
    if (!Array.isArray(comments) || comments.length === 0) {
        return { rootCount: 0, repliesCount: 0, totalCount: 0 };
    }

    const countReplies = (items) => {
        if (!Array.isArray(items) || items.length === 0) return 0;
        return items.reduce((acc, item) => acc + 1 + countReplies(item?.replies), 0);
    };

    const rootCount = comments.length;
    const repliesCount = comments.reduce((acc, item) => acc + countReplies(item?.replies), 0);

    return {
        rootCount,
        repliesCount,
        totalCount: rootCount + repliesCount,
    };
}

/**
 * Non-mutating sort for top-level comments.
 * @param {Array} comments
 * @param {'newest'|'highest'|'lowest'} sortBy
 * @returns {Array}
 */
export function sortComments(comments, sortBy = 'newest') {
    if (!Array.isArray(comments) || comments.length === 0) return [];

    const getTime = (item) => {
        const ts = Date.parse(item?.createdAt || '');
        return Number.isFinite(ts) ? ts : 0;
    };

    const getRating = (item) => {
        const r = Number(item?.rating);
        return Number.isFinite(r) ? r : 0;
    };

    return [...comments].sort((a, b) => {
        if (sortBy === 'highest') {
            const diff = getRating(b) - getRating(a);
            if (diff !== 0) return diff;
        } else if (sortBy === 'lowest') {
            const diff = getRating(a) - getRating(b);
            if (diff !== 0) return diff;
        }
        return getTime(b) - getTime(a);
    });
}

const OFFICIAL_ADMIN_NAMES = new Set(['مدیریت', 'مدیر']);

/**
 * Determine whether a comment is an official admin response.
 * Prevents regular logged-in users (user.id > 0) from spoofing the admin badge
 * by typing "مدیریت" or "طرح الهی" into the public display-name input.
 * @param {Object} comment
 * @returns {boolean}
 */
export function isOfficialAdminComment(comment) {
    if (!comment) return false;
    if (comment?.user?.role === 'admin') return true;

    const hasRegularUserAccount = Boolean(comment?.user?.id && Number(comment.user.id) > 0);
    if (hasRegularUserAccount) return false;

    const trimmedName = (comment?.name || '').trim();
    return OFFICIAL_ADMIN_NAMES.has(trimmedName);
}
