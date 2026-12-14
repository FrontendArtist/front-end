/**
 * نگاشت اقلام سفارش/خرید بای‌مانی به شکل قابل‌استفاده در دوره‌های من و دسترسی فصل
 */

function isChapterLike(item) {
    if (!item || typeof item !== 'object') return false;
    if (isProductLike(item)) return false;
    const rawType = String(item.itemType || item.type || '').toLowerCase().replace(/_/g, '');
    return rawType === 'coursechapter' || rawType === 'chapter';
}

function isProductLike(item) {
    return Boolean(item && typeof item === 'object' && (
        String(item.itemType || item.type || '').toLowerCase() === 'product' ||
        item.__component === 'order.product-order-item'
    ));
}

function readAmount(value) {
    if (value == null || value === '') return null;
    const amount = Number(value);
    return Number.isFinite(amount) ? amount : null;
}

function readExternalItemId(item) {
    if (item?.externalItemId == null) return null;
    const text = String(item.externalItemId).trim();
    return text === '' ? null : text;
}

/**
 * قلم کالای فیزیکی: نه دوره است و نه به صفحهٔ دوره لینک می‌شود.
 * finalAmountInNoor از قبل مبلغ کل همهٔ تعداد است؛ price همان را نگه می‌دارد و unitPrice قیمت واحد است.
 */
function mapByeMoneyProductItem(item) {
    const externalId = readExternalItemId(item);
    const quantity = Number(item.quantity);
    return {
        id: externalId,
        productExternalId: externalId,
        parentExternalId: item.parentExternalId || null,
        title: item.title || item.itemTitle || null,
        price: item.finalAmountInNoor ?? item.price ?? item.priceInNoor ?? null,
        unitPrice: item.unitPriceInNoor ?? item.priceInNoor ?? null,
        quantity: Number.isFinite(quantity) && quantity > 0 ? quantity : 1,
        purchaseId: item.purchaseId || null,
        transactionId: item.transactionId || null,
        purchasedAtUtc: item.purchasedAtUtc || null,
        financialStatus: item.financialStatus || null,
        deliveryStatus: item.deliveryStatus || null,
        physicalDeliveryStatus: item.physicalDeliveryStatus || null,
        cancelledQuantity: Number(item.cancelledQuantity) || 0,
        refundedRegularInNoor: Number(item.refundedRegularInNoor) || 0,
        refundedGiftInNoor: Number(item.refundedGiftInNoor) || 0,
        trackingCode: item.trackingCode || null,
        trackingProvider: item.trackingProvider || null,
        trackingUrl: item.trackingUrl || null,
        shippedAtUtc: item.shippedAtUtc || null,
        carrierReturnedAtUtc: item.carrierReturnedAtUtc || null,
        carrierReturnResolution: item.carrierReturnResolution || null,
        closedParcelRefundStatus: item.closedParcelRefundStatus || 'None',
        closedParcelRefundedAtUtc: item.closedParcelRefundedAtUtc || null,
        closedParcelRefundAmountInNoor: readAmount(item.closedParcelRefundAmountInNoor),
        type: 'product',
        itemType: 'Product',
        __component: 'order.product-order-item',
    };
}

export function mapByeMoneyLineItem(item) {
    if (!item || typeof item !== 'object') return null;
    if (isProductLike(item)) return mapByeMoneyProductItem(item);
    const isChapter = isChapterLike(item);
    const externalId = readExternalItemId(item);
    const parentExternalId = item.parentExternalId || item.courseDocumentId || null;
    const title = item.title || item.itemTitle || null;

    return {
        id: externalId,
        documentId: isChapter ? parentExternalId : externalId,
        courseDocumentId: isChapter ? parentExternalId : externalId,
        courseId: item.courseId || null,
        chapterId: item.chapterId || null,
        externalCourseId: externalId,
        integrationId: isChapter ? externalId : null,
        parentExternalId: isChapter ? parentExternalId : null,
        title,
        courseTitle: item.itemTitle || (isChapter ? null : title),
        chapterTitle: item.chapterTitle || null,
        slug: item.slug || null,
        courseSlug: item.courseSlug || null,
        price: item.finalAmountInNoor ?? item.priceInNoor ?? item.price ?? null,
        purchaseId: item.purchaseId || null,
        transactionId: item.transactionId || null,
        purchasedAtUtc: item.purchasedAtUtc || null,
        financialStatus: item.financialStatus || null,
        deliveryStatus: item.deliveryStatus || null,
        type: isChapter ? 'chapter' : 'course',
        itemType: item.itemType || (isChapter ? 'CourseChapter' : 'Course'),
        __component: 'order.course-order-item',
    };
}

export function mapByeMoneyPurchaseItem(purchase) {
    if (!purchase || typeof purchase !== 'object') return null;
    return mapByeMoneyLineItem(purchase);
}

function cartKey(value) {
    if (!value) return '';
    const raw = String(value);
    const colon = raw.indexOf(':');
    return (colon >= 0 ? raw.slice(colon + 1) : raw).toLowerCase();
}

/**
 * اقلام واقعی خرید را به سفارش خلاصهٔ بای‌مانی وصل می‌کند تا عنوان و نوع فصل خالی نماند.
 */
export function attachPurchasesToByeMoneyOrder(order, purchases = []) {
    if (!order) return order;
    const orderCartKey = cartKey(order.cartId || order.orderId);
    const orderPurchaseKey = cartKey(String(order.orderId || '').startsWith('purchase:') ? order.orderId : '');
    const matched = (Array.isArray(purchases) ? purchases : []).filter((purchase) => {
        const purchaseCartKey = cartKey(purchase.cartId);
        const purchaseIdKey = cartKey(purchase.purchaseId);
        if (orderCartKey && purchaseCartKey && orderCartKey === purchaseCartKey) return true;
        if (orderPurchaseKey && purchaseIdKey && orderPurchaseKey === purchaseIdKey) return true;
        return false;
    });
    const mapped = matched.map(mapByeMoneyPurchaseItem).filter(Boolean);
    if (mapped.length > 0) {
        return { ...order, items: mapped };
    }
    return order;
}
