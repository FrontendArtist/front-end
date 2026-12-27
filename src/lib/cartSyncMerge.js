import { isSameCartItem, deduplicateCartItems } from '@/lib/cartItemIdentity';
import { cartItemType } from '@/lib/cartItemKey';

function chapterBelongsToCourse(chapter, course) {
    if (cartItemType(chapter) !== 'chapter' || cartItemType(course) !== 'course') return false;
    return [course.id, course.documentId, course.externalCourseId].filter(Boolean).some(id => String(id) === String(chapter.courseId ?? chapter.parentExternalId)) ||
        Boolean(course.slug && chapter.slug?.startsWith(`${course.slug}-chapter-`));
}

// Reapply only local edits. An edit to an existing line must never recreate a line
// that another tab (or a completed purchase) has already removed.
export function rebaseCartItems(base, desired, latest) {
    let result = [...latest];
    for (const before of base) {
        const after = desired.find(item => isSameCartItem(before, item));
        const index = result.findIndex(item => isSameCartItem(before, item));
        if (index < 0) continue;
        if (!after) result.splice(index, 1);
        else if (JSON.stringify(before) !== JSON.stringify(after)) {
            // Only fields actually changed locally belong to this edit.
            const patch = Object.fromEntries(Object.entries(after).filter(([key, value]) => JSON.stringify(before[key]) !== JSON.stringify(value)));
            if (cartItemType(after) === 'product' && Object.hasOwn(patch, 'quantity')) {
                const delta = (Number(after.quantity) || 1) - (Number(before.quantity) || 1);
                const quantity = (Number(result[index].quantity) || 1) + delta;
                if (quantity <= 0) { result.splice(index, 1); continue; }
                patch.quantity = Math.min(quantity, typeof result[index].stock === 'number' ? Math.max(1, result[index].stock) : Infinity);
            }
            result[index] = { ...result[index], ...patch };
        }
    }
    for (const after of desired) {
        if (base.some(item => isSameCartItem(item, after))) continue;
        const index = result.findIndex(item => isSameCartItem(item, after));
        if (index < 0) {
            if (result.some(item => chapterBelongsToCourse(after, item))) continue;
            result = result.filter(item => !chapterBelongsToCourse(item, after));
            result.push(after);
        }
        else if (cartItemType(after) === 'product') {
            const item = result[index];
            const stock = typeof item.stock === 'number' ? Math.max(1, item.stock) : Infinity;
            result[index] = { ...item, quantity: Math.min(stock, (Number(item.quantity) || 1) + (Number(after.quantity) || 1)) };
        }
    }
    return deduplicateCartItems(result);
}

export const GUEST_CART_KEY = 'guest-cart-shared-v1';
export const SERVER_CART_EVENT_KEY = 'server-cart-changed-v1';
export function readGuestCart() {
    try {
        const items = JSON.parse(localStorage.getItem(GUEST_CART_KEY));
        return Array.isArray(items) ? items : null;
    } catch { return null; }
}
export function saveGuestEdit(base, desired, isGuest = () => true) {
    const commit = () => {
        if (!isGuest()) return desired;
        const items = rebaseCartItems(base, desired, readGuestCart() ?? base);
        localStorage.setItem(GUEST_CART_KEY, JSON.stringify(items));
        return items;
    };
    if (navigator.locks?.request) return navigator.locks.request(GUEST_CART_KEY, commit);
    return Promise.resolve().then(commit);
}
