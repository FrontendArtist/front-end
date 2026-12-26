import { create } from 'zustand';
import { isSameCartItem, deduplicateCartItems, getCartItemExternalId } from '@/lib/cartItemIdentity';
import { isSameCartKey, cartItemType } from '@/lib/cartItemKey';
import { persist } from 'zustand/middleware';
import { rebaseCartItems, readGuestCart, saveGuestEdit } from '@/lib/cartSyncMerge';
import { removeOrderItems } from '@/lib/cartRecovery';
import { cancelOrdersAfterRemoval } from '@/lib/client/cartRemovalApi';
import { cancelActiveCourseCart, hasActiveCourseCart } from '@/lib/courseCartApi';
import { getSession } from 'next-auth/react';

async function cancelActiveByeMoneyCartBestEffort(userId) {
    if (!userId || !hasActiveCourseCart?.(userId)) return;
    try {
        const session = await getSession();
        const jwt = session?.user?.jwt;
        if (!jwt) return;
        await cancelActiveCourseCart(userId, jwt);
    } catch {
        // شکست لغو سبد بای‌مانی نباید به‌روزرسانی سبد محلی یا UI را متوقف کند.
    }
}

function subtractPurchasedLines(items, purchasedLines) {
    const normalizeType = (rawType) => {
        if (rawType === 'chapter' || rawType === 'course_chapter') return 'course_chapter';
        if (rawType === 'product' || !rawType) return 'product';
        return 'course';
    };
    const purchasedQuantities = new Map();
    for (const line of purchasedLines) {
        const extId = line?.externalId ? String(line.externalId).trim().toLowerCase() : '';
        if (!extId) continue;
        const pairKey = `${normalizeType(line.type)}:${extId}`;
        const qty = Number.isSafeInteger(Number(line.quantity)) && Number(line.quantity) > 0 ? Number(line.quantity) : 1;
        purchasedQuantities.set(pairKey, (purchasedQuantities.get(pairKey) || 0) + qty);
    }
    if (purchasedQuantities.size === 0) return items;
    return items.flatMap((item) => {
        const extId = getCartItemExternalId(item);
        if (!extId) return [item];
        const itemType = normalizeType(cartItemType(item));
        const pairKey = `${itemType}:${String(extId).trim().toLowerCase()}`;
        const boughtQty = purchasedQuantities.get(pairKey) || 0;
        if (boughtQty <= 0) return [item];
        const currentQty = Number(item.quantity) || 1;
        if (itemType === 'product' && currentQty > boughtQty) {
            purchasedQuantities.set(pairKey, 0);
            return [{ ...item, quantity: currentQty - boughtQty }];
        }
        purchasedQuantities.set(pairKey, Math.max(0, boughtQty - currentQty));
        return [];
    });
}

// If sessionStorage is blocked, keep ownership unique for this document instead
// of silently sharing an unidentified pending write with other tabs.
let fallbackCartTabId = null;
function getCartTabId() {
    if (typeof window === 'undefined') return null;
    const newId = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
    try {
        const existing = sessionStorage.getItem('cart-tab-id');
        if (existing) return existing;
        const id = newId();
        sessionStorage.setItem('cart-tab-id', id);
        return id;
    } catch {
        return fallbackCartTabId ??= newId();
    }
}

function isForeignPendingCart(persisted) {
    if (persisted?.userId == null || (!persisted.pendingCartSync && !persisted.cartWriteInFlight)) return false;
    // Old pre-hotfix local edits have no writer ID; keep that migration behavior,
    // but never replay an unidentified in-flight server mutation.
    return persisted.writerTabId
        ? persisted.writerTabId !== getCartTabId()
        : Boolean(persisted.cartWriteInFlight);
}

export function normalizeCartRevision(value) {
    if (value === null || value === undefined || value === '') return null;
    const num = Number(value);
    if (!Number.isSafeInteger(num) || num < 0) return null;
    return num;
}

/**
 * فروشگاه سبد خرید با استفاده از Zustand
 * این استور برای مدیریت محصولات و دوره‌های موجود در سبد خرید استفاده می‌شود
 * داده‌ها در LocalStorage ذخیره می‌شوند تا بعد از بستن مرورگر حفظ شوند
 */
export const useCartStore = create(
    persist(
        (rawSet, get) => {
            // مبلغ کوپن فقط برای همان اقلام و همان کاربر معتبر است.
            let guestWrites = 0;
            const set = (patch) => rawSet(state => {
                const next = typeof patch === 'function' ? patch(state) : patch;
                if (next.items && next.items !== state.items) {
                    next.cartSyncRevision = (state.cartSyncRevision || 0) + 1;
                    if (Object.hasOwn(next, 'userId') && String(next.userId) !== String(state.userId)) {
                        next.pendingBaseItems = null;
                        next.needsServerRebase = false;
                        next.pendingPurchaseLines = [];
                        next.cartWriteInFlight = null;
                        next.deferredServerCart = null;
                    } else if (next.pendingCartSync !== false) {
                        if (!Object.hasOwn(next, 'pendingBaseItems') && (!state.pendingCartSync || !state.pendingBaseItems)) next.pendingBaseItems = state.items;
                        if (state.userId == null && typeof window !== 'undefined') {
                            const revision = next.cartSyncRevision;
                            guestWrites++;
                            saveGuestEdit(state.items, next.items, () => get().userId == null).then(items => {
                                if (get().userId == null && get().cartSyncRevision === revision) {
                                    rawSet(current => {
                                        const changed = JSON.stringify(items) !== JSON.stringify(current.items);
                                        // تأیید ذخیرهٔ همان اقلام نباید اعتبارسنجی کوپن در جریان را باطل کند.
                                        return {
                                            pendingBaseItems: null,
                                            pendingCartSync: false,
                                            needsServerRebase: false,
                                            pendingPurchaseLines: [],
                                            ...(changed ? {
                                                items,
                                                appliedCoupon: current.appliedCoupon && items.length
                                                    ? { code: current.appliedCoupon.code, pending: true }
                                                    : null,
                                            } : {}),
                                        };
                                    });
                                }
                            }).catch(() => {}).finally(() => { guestWrites--; if (!guestWrites) get().syncGuestCart(); });
                        }
                    }
                    if (!Object.hasOwn(next, 'pendingCartSync')) {
                        next.pendingCartSync = true;
                    }
                }
                if (next.items && JSON.stringify(next.items.map(item => [item.type, item.variantId || item.integrationId || item.documentId || item.externalCourseId || item.id, item.quantity || 1]).sort()) !==
                    JSON.stringify(state.items.map(item => [item.type, item.variantId || item.integrationId || item.documentId || item.externalCourseId || item.id, item.quantity || 1]).sort())) {
                    next.courseCartRevision = (state.courseCartRevision || 0) + 1;
                }
                if (next.items && next.items !== state.items && !Object.hasOwn(next, 'appliedCoupon')) {
                    return { ...next, appliedCoupon: next.items.length && state.appliedCoupon
                        ? { code: state.appliedCoupon.code, pending: true } : null, couponError: '' };
                }
                return next;
            });
            return ({
            /**
             * آرایه آیتم‌های موجود در سبد خرید
             * هر آیتم شامل: id, slug, title, price, image, quantity, type
             */
            items: [],
            courseCartRevision: 0,
            hydratedUserId: null,
            pendingCartSync: false,
            pendingBaseItems: null,
            pendingPurchaseLines: [],
            needsServerRebase: false,
            cartWriteInFlight: null,
            deferredServerCart: null,
            syncGuestCart: () => {
                if (get().userId != null || guestWrites) return;
                const items = readGuestCart();
                if (!items || JSON.stringify(items) === JSON.stringify(get().items)) return;
                rawSet(state => ({ items, pendingCartSync: false, pendingBaseItems: null,
                    cartSyncRevision: state.cartSyncRevision + 1, courseCartRevision: state.courseCartRevision + 1,
                    appliedCoupon: state.appliedCoupon && items.length ? { code: state.appliedCoupon.code, pending: true } : null }));
            },
            cartSyncRevision: 0,
            cartRevision: null,
            processedOrders: {},
            removalError: null,
            removeItemManually: async (itemId, type) => {
                const userId = get().userId;
                const removed = get().items.find(item => isSameCartKey(item, itemId, type));
                if (!removed) return;
                const remaining = get().items.filter(item => !isSameCartKey(item, itemId, type));
                set({ items: remaining, removalError: null });
                if (!userId) return;
                // ویرایش سبد نباید رزرو فعال بای‌مانی را خودکار لغو کند؛ جایگزینی فقط با اقدام صریح در پرداخت انجام می‌شود.
                try {
                    await cancelOrdersAfterRemoval(removed, remaining);
                } catch (error) {
                    if (get().userId !== userId) return;
                    // شکست درخواست نباید کاربر را با سفارش معلق و حذف نهایی قلم تنها بگذارد.
                    set({ items: get().items.some(item => isSameCartKey(item, itemId, type)) ? get().items : [...get().items, removed], removalError: error.message });
                }
            },
            completeOrder: (userId, orderId, purchased) => {
                const key = `${userId}:${orderId}`;
                if (get().processedOrders[key]) return false;
                set({ items: removeOrderItems(get().items, purchased), appliedCoupon: null,
                    processedOrders: { ...get().processedOrders, [key]: true } });
                return true;
            },
            completeBatch: (userId, batchId, purchasedLines) => {
                if (!userId || !batchId || !Array.isArray(purchasedLines) || purchasedLines.length === 0) return false;
                const key = `${userId}:batch:${batchId}`;
                if (get().processedOrders[key]) return false;
                const state = get();
                const nextItems = subtractPurchasedLines(state.items, purchasedLines);
                if (nextItems === state.items) return false;
                const pendingBaseItems = state.pendingCartSync ? subtractPurchasedLines(state.pendingBaseItems ?? state.items, purchasedLines) : null;
                const nextCoupon = nextItems.length === 0
                    ? null
                    : (get().appliedCoupon ? { code: get().appliedCoupon.code, pending: true } : null);
                set({
                    items: nextItems,
                    appliedCoupon: nextCoupon,
                    couponError: '',
                    processedOrders: { ...get().processedOrders, [key]: true },
                    pendingCartSync: state.pendingCartSync,
                    pendingBaseItems,
                    needsServerRebase: state.pendingCartSync,
                    pendingPurchaseLines: state.pendingCartSync ? [...(state.pendingPurchaseLines || []), ...purchasedLines] : [],

                });
                return true;
            },
            finishCartWrite: () => {
                const deferred = get().deferredServerCart;
                rawSet({ cartWriteInFlight: null, deferredServerCart: null });
                if (deferred) get().applyServerCart(deferred.data, { afterPurchase: deferred.afterPurchase });
            },
            applyServerCart: (serverCartData, { expectedSyncRevision = null, afterPurchase = false } = {}) => {
                const state = get();
                if (state.cartWriteInFlight && afterPurchase) {
                    rawSet({ deferredServerCart: { data: serverCartData, afterPurchase } });
                    return { applied: false, reason: 'cart_write_in_flight' };
                }
                if (expectedSyncRevision !== null && state.cartSyncRevision !== expectedSyncRevision && !state.pendingBaseItems) {
                    return { applied: false, reason: 'local_mutated_in_flight' };
                }
                const localRevision = normalizeCartRevision(state.cartRevision);
                const serverRevision = normalizeCartRevision(serverCartData?.revision);
                const serverItems = deduplicateCartItems(serverCartData?.state?.items || []);
                if (serverRevision !== null && localRevision !== null && serverRevision < localRevision) {
                    return { applied: false, reason: 'server_not_newer' };
                }
                if (state.pendingCartSync && state.pendingBaseItems && serverRevision === null && localRevision === null && !serverCartData) {
                    // No versioned server cart exists yet; preserve local guest/legacy edits.
                    rawSet({ pendingBaseItems: [], cartRevision: null, needsServerRebase: false, pendingPurchaseLines: [] });
                    return { applied: false, reason: 'local_preserved' };
                }
                if (state.pendingCartSync && state.pendingBaseItems) {
                    const items = rebaseCartItems(state.pendingBaseItems, state.items, serverItems);
                    rawSet({ items, pendingBaseItems: serverItems, pendingCartSync: true, needsServerRebase: false, pendingPurchaseLines: [],
                        cartRevision: serverRevision, cartSyncRevision: state.cartSyncRevision + 1,
                        courseCartRevision: state.courseCartRevision + 1,
                        appliedCoupon: state.appliedCoupon && items.length ? { code: state.appliedCoupon.code, pending: true } : null });
                    return { applied: true, revision: serverRevision };
                }
                if (state.pendingCartSync && (serverRevision === localRevision || serverRevision === null)) {
                    return { applied: false, reason: 'local_preserved' };
                }
                if (serverRevision === localRevision && (serverRevision === null ? state.items.length : !afterPurchase)) {
                    return { applied: false, reason: 'server_not_newer' };
                }
                rawSet({ items: serverItems, appliedCoupon: null, couponError: '', cartRevision: serverRevision,
                    pendingBaseItems: null, pendingCartSync: false, needsServerRebase: false, pendingPurchaseLines: [],
                    cartSyncRevision: state.cartSyncRevision + 1, courseCartRevision: state.courseCartRevision + 1 });
                return { applied: true, revision: serverRevision, ...(serverItems.length === 0 && { cleared: true }) };
            },
            acknowledgeCartSave: (sentItems, sentRevision, serverData) => {
                const state = get();
                const revision = normalizeCartRevision(serverData?.revision);
                const serverItems = serverData?.state?.items ?? sentItems;
                if (state.needsServerRebase) {
                    rawSet({ cartRevision: revision ?? state.cartRevision, pendingCartSync: true,
                        pendingBaseItems: subtractPurchasedLines(sentItems, state.pendingPurchaseLines || []),
                        cartSyncRevision: state.cartSyncRevision + 1 });
                    return;
                }
                const changed = state.cartSyncRevision !== sentRevision;
                // A second edit during PUT is relative to the snapshot just acknowledged.
                const items = changed ? rebaseCartItems(sentItems, state.items, serverItems) : serverItems;
                rawSet({ items, cartRevision: revision ?? state.cartRevision,
                    pendingBaseItems: changed ? serverItems : null, pendingCartSync: changed,
                    cartSyncRevision: state.cartSyncRevision + 1 });
            },

            /**
             * افزودن آیتم به سبد خرید
             * @param {Object} rawItem - آیتم مورد نظر برای افزودن
             * منطق:
             * - اگر آیتم از نوع 'course' باشد، فقط یکبار اضافه می‌شود (quantity همیشه 1)
             * - اگر آیتم از نوع 'product' باشد و قبلاً موجود باشد، quantity آن +1 می‌شود
             * - اگر آیتم از نوع 'product' باشد و موجود نباشد، با quantity=1 اضافه می‌شود
             */
            addItem: (rawItem) => {
                let rawPrice = rawItem.price;
                let finalPrice = 0;
                
                if (rawItem.priceNoor !== undefined && rawItem.priceNoor !== null) {
                    finalPrice = Number(rawItem.priceNoor) || 0;
                } else if (typeof rawPrice === 'object' && rawPrice !== null) {
                    finalPrice = Number(rawPrice.noor ?? rawPrice.toman) || 0;
                } else {
                    finalPrice = Number(rawPrice) || 0;
                }
                
                if (finalPrice <= 0 && process.env.NODE_ENV === 'development') {
                    console.warn(`⚠️ Warning: Item "${rawItem.title || rawItem.id}" was added to cart with an invalid or zero price.`, rawItem);
                }

                const rawImg = rawItem.image;
                let imageUrl = '/images/forempties2.png';
                if (typeof rawImg === 'string' && rawImg.trim() !== '') {
                    imageUrl = rawImg.trim();
                } else if (rawImg && typeof rawImg === 'object' && rawImg.url) {
                    imageUrl = rawImg.url;
                }

                const rawNormal = rawItem.normalPrice || rawItem.originalPriceNoor || rawItem.originalPrice || (typeof rawItem.price === 'object' ? (rawItem.price?.originalNoor ?? rawItem.price?.original) : finalPrice);
                const normalPrice = Number(rawNormal) || finalPrice;

                const item = { 
                    ...rawItem, 
                    price: finalPrice,
                    priceNoor: finalPrice,
                    normalPrice: normalPrice,
                    domesticPrice: rawItem.domesticPrice ?? finalPrice,
                    domesticOriginalPrice: rawItem.domesticOriginalPrice ?? normalPrice,
                    originalPrice: normalPrice,
                    originalPriceNoor: normalPrice,
                    internationalPrice: rawItem.internationalPrice ? Number(rawItem.internationalPrice) : null,
                    image: imageUrl 
                };
                const currentItems = get().items;

                const existingItemIndex = currentItems.findIndex(
                    (cartItem) => isSameCartItem(cartItem, item)
                );

                if (existingItemIndex !== -1) {
                    if (item.type === 'course' || item.type === 'chapter') {
                        return;
                    }

                    const updatedItems = [...currentItems];
                    const existingItem = updatedItems[existingItemIndex];
                    const maxStock = typeof existingItem.stock === 'number' ? existingItem.stock : (typeof item.stock === 'number' ? item.stock : null);

                    if (maxStock !== null && existingItem.quantity >= maxStock) {
                        return;
                    }

                    updatedItems[existingItemIndex] = {
                        ...existingItem,
                        stock: maxStock !== null ? maxStock : existingItem.stock,
                        quantity: (Number(existingItem.quantity) || 1) + 1,
                    };

                    set({ items: updatedItems });
                    // افزودن/تغییر قلم سبد فقط خواندنی نسبت به رزرو سرور است.
                } else {
                    const maxStock = typeof item.stock === 'number' ? item.stock : null;
                    if (maxStock !== null && maxStock <= 0) {
                        return;
                    }

                    let cleanItems = currentItems;

                    // اگر دوره کامل اضافه شود، فصل‌های تکی همان دوره از سبد حذف می‌شوند تا هزینه مضاعف دریافت نشود
                    if (item.type === 'course') {
                        cleanItems = currentItems.filter((cartItem) => {
                            if (cartItem.type !== 'chapter') return true;
                            const matchesCourseId = item.id && String(cartItem.courseId) === String(item.id);
                            const matchesDocId = item.documentId && String(cartItem.courseId) === String(item.documentId);
                            const matchesSlug = item.slug && cartItem.slug && cartItem.slug.startsWith(`${item.slug}-chapter-`);
                            return !matchesCourseId && !matchesDocId && !matchesSlug;
                        });
                    } else if (item.type === 'chapter') {
                        // اگر دوره کامل در سبد باشد، افزودن فصل تکی از همان دوره نادیده گرفته می‌شود
                        const parentCourseInCart = currentItems.some((ci) => {
                            if (ci.type !== 'course') return false;
                            const matchesCourseId = item.courseId && String(ci.id) === String(item.courseId);
                            const matchesDocId = item.courseId && ci.documentId && String(ci.documentId) === String(item.courseId);
                            const matchesSlug = ci.slug && item.slug && item.slug.startsWith(`${ci.slug}-chapter-`);
                            return matchesCourseId || matchesDocId || matchesSlug;
                        });
                        if (parentCourseInCart) {
                            return;
                        }
                    }

                    set({
                        items: [
                            ...cleanItems,
                            {
                                ...item,
                                stock: maxStock,
                                quantity: 1,
                            },
                        ],
                    });
                    // افزودن قلم سبد نباید رزرو فعال سرور را خودکار لغو کند.
                }
            },

            /**
             * آزادسازی بهترین‌تلاش سبد Ready وقتی آدرس تحویل عوض شده و پیش‌نمایش تازه
             * نباید به رزرو موجودی یا کوپن همان خریدار بخورد. شکستش UI را متوقف نمی‌کند.
             */
            cancelActiveCartBestEffort: () => cancelActiveByeMoneyCartBestEffort(get().userId),

            /**
             * به‌روزرسانی متادیتای مبدأ ارسال کالاهای سبد بدون ابطال رزرو یا تغییر کوپن.
             */
            syncItemOrigins: (originsMap) => {
                if (!originsMap || typeof originsMap !== 'object') return;
                const currentItems = get().items;
                let changed = false;
                const updatedItems = currentItems.map((item) => {
                    if (cartItemType(item) !== 'product') return item;
                    const extId = getCartItemExternalId(item);
                    const docId = item.documentId ? String(item.documentId) : null;
                    const varId = item.variantId ? String(item.variantId).toLowerCase() : null;
                    const fresh = (varId && originsMap[varId]) || (extId && originsMap[String(extId).toLowerCase()]) || (extId && originsMap[extId]) || (docId && originsMap[docId]);
                    if (!fresh || (!fresh.id && !fresh.label)) return item;
                    if (item.shippingOrigin?.id === fresh.id && item.shippingOrigin?.label === fresh.label) {
                        return item;
                    }
                    changed = true;
                    return { ...item, shippingOrigin: fresh };
                });
                if (changed) {
                    rawSet((state) => ({
                        items: updatedItems,
                        cartSyncRevision: (state.cartSyncRevision || 0) + 1,
                    }));
                }
            },

            /**
             * بروزرسانی قیمت دوره‌های موجود در سبد خرید بر اساس وضعیت کاربر (خارجی یا داخلی)
             */
            updateUserPricing: (isForeign) => {
                const currentItems = get().items;
                let hasChanges = false;
                const updatedItems = currentItems.map((item) => {
                    if (item.type === 'course' && item.internationalPrice && Number(item.internationalPrice) > 0) {
                        const targetPrice = isForeign ? Number(item.internationalPrice) : Number(item.domesticPrice ?? item.price);
                        const originalPrice = isForeign ? targetPrice : Number(item.domesticOriginalPrice ?? item.originalPrice ?? targetPrice);
                        if (item.price !== targetPrice || item.priceNoor !== targetPrice) {
                            hasChanges = true;
                            return {
                                ...item,
                                normalPrice: item.normalPrice || item.price,
                                price: targetPrice,
                                priceNoor: targetPrice,
                                originalPrice,
                                originalPriceNoor: originalPrice,
                                isInternationalPrice: isForeign,
                            };
                        }
                    }
                    return item;
                });
                if (hasChanges) {
                    set({ items: updatedItems });
                }
            },

            removeItem: (itemId, type) => {
                set({
                    items: get().items.filter((item) => !isSameCartKey(item, itemId, type)),
                });
            },

            updateQuantity: (itemId, newQuantity, type) => {
                const currentItems = get().items;
                const itemIndex = currentItems.findIndex((item) => isSameCartKey(item, itemId, type));

                if (itemIndex === -1) return;

                const item = currentItems[itemIndex];

                if (item.type === 'course' || item.type === 'chapter') {
                    return;
                }

                if (newQuantity < 1) {
                    get().removeItemManually(itemId, type);
                    return;
                }

                const maxStock = typeof item.stock === 'number' ? item.stock : null;
                let targetQuantity = newQuantity;

                if (maxStock !== null && targetQuantity > maxStock) {
                    targetQuantity = maxStock;
                }

                const updatedItems = [...currentItems];
                const itemToUpdate = updatedItems[itemIndex];
                updatedItems[itemIndex] = {
                    ...itemToUpdate,
                    quantity: targetQuantity,
                };

                set({ items: updatedItems });
                // تغییر تعداد نباید رزرو فعال بای‌مانی را خودکار لغو کند.
            },

            /**
             * اطلاعات کوپن تخفیف اعمال شده
             * { code, title, discountType, discountValue, discountAmount, originalTotalPrice, finalTotalPrice }
             */
            appliedCoupon: null,
            couponError: '',

            validateCoupon: async (code, { preserveOnExhausted = false } = {}) => {
                const { items, userId, appliedCoupon } = get();
                if (!items.length || !code?.trim()) return;
                // کوپن دوره و فصل همراه پیش‌نمایش قیمت استرپی بررسی می‌شود؛ این مرحله رزرو نمی‌کند.
                if (items.every(item => item.type === 'course' || item.type === 'chapter')) {
                    if (appliedCoupon?.code === code.trim() &&
                        appliedCoupon.validationItems === items && appliedCoupon.validationUserId === userId && !appliedCoupon.pending) return;
                    set({ appliedCoupon: { code: code.trim(), pending: false, awaitingQuote: true,
                        discountAmount: 0, validationItems: items, validationUserId: userId }, couponError: '' });
                    return;
                }
                if (appliedCoupon?.code === code.trim() && appliedCoupon.validating && appliedCoupon.validationItems === items && appliedCoupon.validationUserId === userId) return;
                const pending = { code: code.trim(), pending: true, validating: true, validationItems: items, validationUserId: userId };
                set({ appliedCoupon: pending, couponError: '' });
                try {
                    const response = await fetch('/api/coupons/validate', {
                        method: 'POST', headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ code: pending.code, cartItems: items, currentTotal: selectTotalPrice({ items }) }),
                    });
                    const data = await response.json();
                    if (get().appliedCoupon !== pending || get().items !== items || get().userId !== userId) return;
                    if (!response.ok || !data.valid) {
                        const isCapacityExhausted = data?.code === 'COUPON_EXHAUSTED' || /ظرفیت/.test(String(data?.message || ''));
                        if (preserveOnExhausted && isCapacityExhausted) {
                            set({
                                appliedCoupon: {
                                    code: pending.code,
                                    pending: false,
                                    awaitingQuote: true,
                                    discountAmount: 0,
                                    validationItems: items,
                                    validationUserId: userId,
                                },
                                couponError: '',
                            });
                            return;
                        }
                        set({ appliedCoupon: null, couponError: data.message || 'کد تخفیف برای سبد فعلی معتبر نیست.' });
                        return;
                    }
                    const total = selectTotalPrice({ items });
                    const discount = Number(data.discountAmount);
                    if (!Number.isFinite(discount) || discount < 0 || discount > total ||
                        Number(Number(data.originalTotalPrice).toFixed(4)) !== total ||
                        Number(Number(data.finalTotalPrice).toFixed(4)) !== Number((total - discount).toFixed(4))) {
                        set({ appliedCoupon: null, couponError: 'مبلغ تخفیف با سبد فعلی هماهنگ نیست. دوباره تلاش کنید.' });
                        return;
                    }
                    get().applyCoupon(data);
                } catch {
                    if (get().appliedCoupon === pending && get().items === items && get().userId === userId) {
                        set({ appliedCoupon: null, couponError: 'خطا در برقراری ارتباط با سرور. دوباره تلاش کنید.' });
                    }
                }
            },

            /**
             * اعمال کوپن تخفیف در سبد خرید
             */
            applyCoupon: (couponData) => {
                set({ appliedCoupon: { ...couponData, pending: false, validationItems: get().items, validationUserId: get().userId }, couponError: '' });
            },

            /**
             * حذف کوپن تخفیف
             */
            removeCoupon: () => {
                set({ appliedCoupon: null, couponError: '' });
            },

            /**
             * شناسه کاربری مرتبط با این سبد خرید جهت جلوگیری از Session Fixation
             */
            userId: null,

            /**
              * تنظیم شناسه کاربری و پاکسازی خودکار در صورت تغییر کاربر
              */
            setCartUser: (newUserId) => {
                const currentUserId = get().userId;
                if (currentUserId == null && newUserId != null && typeof window !== 'undefined') {
                    try { localStorage.removeItem('guest-cart-shared-v1'); } catch { /* storage unavailable */ }
                }
                if (currentUserId != null && String(currentUserId) !== String(newUserId)) {
                    set({ items: [], appliedCoupon: null, userId: newUserId, hydratedUserId: null, pendingCartSync: false, cartRevision: null });
                } else {
                    set({ userId: newUserId, hydratedUserId: null });
                }
            },

            /**
             * حذف دوره‌ها و فصل‌های پرداخت‌شده از سبد خرید
             * @param {Object} params
             * @param {Array<number>} [params.courseIds] - شناسه‌های دوره‌های خریداری شده
             * @param {Array<string>} [params.courseSlugs] - اسلاگ‌های دوره‌های خریداری شده
             * @param {Array<number>} [params.chapterIds] - شناسه‌های فصل‌های خریداری شده
             * @returns {boolean} آیا آیتمی حذف شد یا خیر
             */
            removePaidCoursesAndChapters: ({ courseIds = [], courseSlugs = [], chapterIds = [], chapterIntegrationIds = [] } = {}) => {
                const numCourseIds = (courseIds || []).map(Number).filter(Boolean);
                const strCourseSlugs = (courseSlugs || []).filter(Boolean);
                const numChapterIds = (chapterIds || []).map(Number).filter(Boolean);
                const strIntegrationIds = (chapterIntegrationIds || []).map(id => String(id).toLowerCase()).filter(Boolean);

                if (numCourseIds.length === 0 && strCourseSlugs.length === 0 && numChapterIds.length === 0 && strIntegrationIds.length === 0) {
                    return false;
                }

                const currentItems = get().items;
                const filtered = currentItems.filter((item) => {
                    if (item.type === 'course') {
                        const idMatches = numCourseIds.includes(Number(item.id)) || numCourseIds.includes(Number(item.courseId));
                        const slugMatches = item.slug && strCourseSlugs.includes(item.slug);
                        return !idMatches && !slugMatches;
                    }
                    if (item.type === 'chapter') {
                        const rawChapId = Number(item.chapterId || (typeof item.id === 'string' ? item.id.replace('chapter-', '') : item.id));
                        const isChapPaid = numChapterIds.includes(rawChapId);
                        const isIntPaid = item.integrationId && strIntegrationIds.includes(String(item.integrationId).toLowerCase());
                        const isExtPaid = item.externalCourseId && strIntegrationIds.includes(String(item.externalCourseId).toLowerCase());
                        const isParentPaid = item.courseId && numCourseIds.includes(Number(item.courseId));
                        return !isChapPaid && !isIntPaid && !isExtPaid && !isParentPaid;
                    }
                    return true;
                });

                if (filtered.length !== currentItems.length) {
                    set({ items: filtered });
                    return true;
                }
                return false;
            },

            /**
             * پاکسازی کامل سبد خرید (خروج از حساب؛ بدون لغو سرور)
             * تمام آیتم‌ها (محصولات و دوره‌ها) و کوپن تخفیف حذف می‌شوند
             */
            clearCart: () => {
                set({ items: [], appliedCoupon: null, userId: null, pendingCartSync: false, cartRevision: null });
            },
            /**
             * پاکسازی دستی سبد خرید توسط کاربر همراه با لغو غیرمسدودکننده سبد فعال بای‌مانی
             */
            clearCartManually: () => {
                set({ items: [], appliedCoupon: null, pendingCartSync: true });
            },
            });
        },
        {
            // نام کلید ذخیره‌سازی در LocalStorage
            name: 'cart-storage',
            // مبلغ ذخیره‌شده بازیابی نمی‌شود؛ فقط کد برای بررسی مجدد نگه داشته می‌شود.
            merge: (persisted, current) => ({ ...current, ...persisted,
                ...(isForeignPendingCart(persisted)
                    ? { pendingCartSync: false, pendingBaseItems: null, needsServerRebase: false, pendingPurchaseLines: [], cartWriteInFlight: null } : {}),
                items: Array.isArray(persisted?.items) ? deduplicateCartItems(isForeignPendingCart(persisted) ? (persisted.pendingBaseItems ?? []) : persisted.items) : current.items,
                cartRevision: normalizeCartRevision(persisted?.cartRevision),
                appliedCoupon: persisted?.items?.length && persisted?.appliedCoupon?.code
                    ? { code: persisted.appliedCoupon.code, pending: true } : null,
            }),

            // نسخه استور برای مایگریشن تغییرات استیت در کاربرانی که از قبل دیتا دارند
            version: 3,
            migrate: (persistedState, version) => {
                if (version < 2) {
                    if (persistedState?.items) {
                        persistedState.items = persistedState.items.map(item => {
                            let rawPrice = item.priceNoor ?? item.price;
                            let finalPrice = 0;
                            if (typeof rawPrice === 'object' && rawPrice !== null) {
                                finalPrice = Number(rawPrice.noor ?? rawPrice.toman) || 0;
                            } else {
                                finalPrice = Number(rawPrice) || 0;
                            }
                            return { ...item, price: finalPrice, priceNoor: finalPrice };
                        });
                    }
                }
                return persistedState;
            },

            /**
             * تنظیمات ذخیره‌سازی
             * items, appliedCoupon و userId در LocalStorage ذخیره می‌شوند
             */
            partialize: (state) => ({
                items: state.items,
                courseCartRevision: state.courseCartRevision,
                pendingCartSync: state.pendingCartSync,
                pendingBaseItems: state.pendingBaseItems,
                writerTabId: getCartTabId(),
                needsServerRebase: state.needsServerRebase,
                pendingPurchaseLines: state.pendingPurchaseLines,
                cartWriteInFlight: state.cartWriteInFlight,
                cartSyncRevision: state.cartSyncRevision,
                cartRevision: state.cartRevision,
                appliedCoupon: state.appliedCoupon ? { code: state.appliedCoupon.code, pending: true } : null,
                userId: state.userId,
                processedOrders: state.processedOrders,
            }),
        }
    )
);

/**
 * سلکتورهای کمکی برای محاسبات مشتق‌شده از state
 * این توابع به صورت خودکار زمانی که items یا appliedCoupon تغییر می‌کند، مقادیر جدید را محاسبه می‌کنند
 */

/**
 * محاسبه قیمت ناخالص کل سبد خرید بر مبنای واحد نور
 * @param {Object} state - state کامل استور
 * @returns {number} - مجموع قیمت تمام آیتم‌های سبد به نور
 */
export const selectTotalPrice = (state) => {
    const sum = (state.items || []).reduce((total, item) => total + (Number(item.priceNoor ?? item.price) || 0) * (Number(item.quantity) || 1), 0);
    return Number(sum.toFixed(4));
};

/**
 * تخفیف مستقیم اقلام به نور. کسر فصل‌های قبلی تخفیف نیست و در این مقدار نمی‌آید.
 */
export const selectItemLevelDiscount = (state) => {
    const sum = (state.items || []).reduce((total, item) => {
        const orig = Number(item.originalPriceNoor ?? item.originalPrice ?? item.normalPrice) || 0;
        const current = Number(item.priceNoor ?? item.price) || 0;
        const deducted = Number(item.deductedAmount) || 0;
        const qty = Number(item.quantity) || 1;
        const preDeductionPrice = current + deducted;
        return total + (orig > preDeductionPrice ? (orig - preDeductionPrice) * qty : 0);
    }, 0);
    return Number(sum.toFixed(4));
};

/**
 * محاسبه مجموع مبالغ کسر شده بابت فصل‌های قبلاً خریداری شده
 */
export const selectDeductedAmount = (state) =>
    (state.items || []).reduce((sum, item) => sum + (Number(item.deductedAmount) || 0) * (Number(item.quantity) || 1), 0);

/**
 * محاسبه مبلغ تخفیف کد تخفیف
 */
export const selectCouponPending = (state) => Boolean(state.appliedCoupon &&
    (state.appliedCoupon.pending || state.appliedCoupon.validationItems !== state.items || state.appliedCoupon.validationUserId !== state.userId));

export const selectCouponDiscount = (state) =>
    selectCouponPending(state) ? 0 : Number(Number(state.appliedCoupon?.discountAmount || 0).toFixed(4));

/**
 * محاسبه مبلغ نهایی قابل پرداخت به واحد نور (پس از کسر تخفیف کوپن)
 */
export const selectFinalTotalPrice = (state) => {
    const rawTotal = selectTotalPrice(state);
    const couponDiscount = selectCouponDiscount(state);
    return Number(Math.max(0, rawTotal - couponDiscount).toFixed(4));
};

/**
 * محاسبه تعداد کل آیتم‌های موجود در سبد خرید
 * @param {Object} state - state کامل استور
 * @returns {number} - تعداد کل آیتم‌های یکتا (برای نمایش روی آیکون سبد خرید)
 */
export const selectItemsCount = (state) => (state.items || []).length;


