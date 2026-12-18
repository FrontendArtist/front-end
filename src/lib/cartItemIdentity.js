import { cartItemType } from './cartItemKey';

export function getCartItemExternalId(item) {
    if (!item || typeof item !== 'object') return null;
    if (item.type === 'chapter' || item.type === 'course_chapter') {
        return item.integrationId || item.externalCourseId || null;
    }
    if (cartItemType(item) === 'product') {
        return item.variantId || item.externalId || item.documentId || item.externalCourseId || (item.id != null ? String(item.id) : null);
    }
    return item.documentId || item.externalCourseId || (item.id != null ? String(item.id) : null);
}

function productCatalogIds(item) {
    const rowIds = [item.id, item.productId].filter(id => id != null).map(String);
    // در سبدهای قدیمی ممکن است شناسهٔ عددی در فیلد documentId هم ذخیره شده باشد.
    return [item.documentId, item.externalId, item.externalCourseId]
        .filter(Boolean)
        .map(String)
        .filter(id => !/^\d+$/.test(id) || !rowIds.includes(id));
}

function sameProduct(first, second) {
    const firstVariant = first.variantId ? String(first.variantId).trim().toLowerCase() : '';
    const secondVariant = second.variantId ? String(second.variantId).trim().toLowerCase() : '';
    if (firstVariant || secondVariant) {
        return firstVariant === secondVariant;
    }

    const firstCatalogIds = productCatalogIds(first);
    const secondCatalogIds = productCatalogIds(second);
    if (firstCatalogIds.length && secondCatalogIds.length) {
        return firstCatalogIds.some(id => secondCatalogIds.includes(id));
    }

    const firstIds = [...firstCatalogIds, first.id, first.productId].filter(id => id != null && id !== '').map(String);
    const secondIds = [...secondCatalogIds, second.id, second.productId].filter(id => id != null && id !== '').map(String);
    return firstIds.some(id => secondIds.includes(id));
}

// هویت کاتالوگ برای دوره، فصل و تنوع کالا ثابت است؛ شناسهٔ عددی ممکن است بین نمایش‌ها متفاوت باشد.
export function isSameCartItem(first, second) {
    const type = cartItemType(first);
    if (type !== cartItemType(second)) return false;
    if (type === 'product') {
        return sameProduct(first, second);
    }
    if (first.type === 'course') {
        const firstId = first.documentId || first.externalCourseId;
        const secondId = second.documentId || second.externalCourseId;
        if (firstId && secondId && String(firstId) === String(secondId)) return true;
    }
    if (first.type === 'chapter') {
        const firstInt = first.integrationId || first.externalCourseId;
        const secondInt = second.integrationId || second.externalCourseId;
        if (firstInt && secondInt && String(firstInt).toLowerCase() === String(secondInt).toLowerCase()) return true;
        if (first.chapterId && second.chapterId && String(first.chapterId) === String(second.chapterId)) {
            const firstParent = first.parentExternalId || first.courseDocumentId || first.courseId;
            const secondParent = second.parentExternalId || second.courseDocumentId || second.courseId;
            if (!firstParent || !secondParent || String(firstParent) === String(secondParent)) return true;
        }
    }
    return first.id != null && second.id != null && String(first.id) === String(second.id);
}

export function deduplicateCartItems(items) {
    const unique = items.filter((item, index) =>
        (item.type !== 'course' && item.type !== 'chapter') ||
        !items.slice(0, index).some(previous => isSameCartItem(previous, item))
    );
    const result = [];
    for (const item of unique) {
        if (cartItemType(item) !== 'product') {
            result.push(item);
            continue;
        }

        const matchingIndex = result.findIndex(previous => isSameCartItem(previous, item));
        if (matchingIndex === -1) {
            result.push(item.type ? item : { ...item, type: 'product' });
            continue;
        }

        const merged = mergeProductRows(result[matchingIndex], item);
        result[matchingIndex] = merged;
        // یک ردیف کامل‌تر ممکن است دو ردیف قدیمی با شناسه‌های متفاوت را به هم وصل کند.
        if (!productCatalogIds(item).length) continue;
        for (let index = result.length - 1; index > matchingIndex; index--) {
            if (!isSameCartItem(item, result[index])) continue;
            result[matchingIndex] = mergeProductRows(result[matchingIndex], result[index]);
            result.splice(index, 1);
        }
    }
    return result;
}

function mergeProductRows(first, second) {
    const stockLimits = [first.stock, second.stock].filter(stock => Number.isSafeInteger(stock) && stock >= 0);
    const stock = stockLimits.length ? Math.min(...stockLimits) : first.stock;
    const quantity = [first.quantity, second.quantity].map(Number)
        .reduce((sum, count) => sum + (Number.isSafeInteger(count) && count > 0 ? count : 1), 0);
    // کالای ناموجود با تعداد معتبر در سبد می‌ماند تا کاربر بتواند آن را حذف کند.
    const maxQuantity = stockLimits.length ? Math.max(1, stock) : Infinity;
    const firstCatalogIds = productCatalogIds(first);
    const secondCatalogIds = productCatalogIds(second);
    const catalogField = (field) => {
        if (firstCatalogIds.includes(String(first[field]))) return first[field];
        if (secondCatalogIds.includes(String(second[field]))) return second[field];
        return undefined;
    };
    return {
        ...first,
        documentId: catalogField('documentId') ?? first.documentId,
        externalId: catalogField('externalId'),
        externalCourseId: catalogField('externalCourseId'),
        productId: first.productId ?? second.productId,
        shippingOrigin: first.shippingOrigin || second.shippingOrigin || null,
        stock,
        quantity: Math.min(quantity, maxQuantity),
    };
}
