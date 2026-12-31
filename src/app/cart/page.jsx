'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import Breadcrumb from '@/components/ui/BreadCrumb/Breadcrumb';
import CardSkeletonHorizontal from '@/components/ui/Skeleton/CardSkeletonHorizontal';
import DiscountCouponInput from '@/components/cart/DiscountCouponInput/DiscountCouponInput';
import EmptyCartState from '@/components/cart/EmptyCartState/EmptyCartState';
import AddressModal from '@/components/cart/AddressModal/AddressModal';
import PriceWithHint from '@/components/ui/PriceWithHint/PriceWithHint';
import { formatPrice } from '@/lib/formatters';
import {
    useCartStore,
    selectTotalPrice,
    selectCouponDiscount,
    selectCouponPending,
    selectFinalTotalPrice,
    selectItemsCount,
    selectItemLevelDiscount,
    selectDeductedAmount,
} from '@/store/useCartStore';
import useAuthStore from '@/store/authStore';
import { executeNoorCartPurchase } from '@/lib/checkoutService';
import usePaymentProcessing from '@/hooks/usePaymentProcessing';
import useReviewNoticeText from '@/hooks/useReviewNoticeText';
import { checkPaymentConnection, invalidatePaymentConnection } from '@/lib/client/paymentConnection';
import { cartItemKey } from '@/lib/cartItemKey';
import { getCartItemExternalId } from '@/lib/cartItemIdentity';
import styles from './Cart.module.scss';
import {
    prepareCourseCart,
    getCourseCartId,
    getExistingCourseCartId,
    getCourseCart,
    getActiveCourseCart,
    adoptActiveCourseCart,
    getStoredCourseCartReservationId,
} from '@/lib/courseCartApi';
import { normalizeNonEmptyUuid } from '@/lib/checkoutReplaceTarget';
import { cartRowExternalId, previewCourseCart, sameCourseCartPrice } from '@/lib/courseCartPreviewApi';
import { getWalletBalanceWithByeMoney } from '@/lib/byeMoneyApi';
import { useAccountOrderItems } from '@/hooks/useAccountOrders';
import { isCartItemPurchasedByUser } from '@/lib/courseAccessUtils';
import { getCartItemDisplayTitle } from '@/lib/courseTitleUtils';
import { cartStockErrorMessage } from '@/lib/cartStockError';
import { quotedShippingAddress, quotedShippingOriginText } from '@/lib/shippingOrigin';
import { isFullAddressLongEnough } from '@/lib/fullAddress';
import { buyerFacingText } from '@/lib/buyerFacingText';
import { groupCartItems } from '@/lib/cartGrouping';
import {
    previewCheckoutBatch,
    getActiveCheckoutBatch,
    cancelCheckoutBatch,
    clearStoredBatchReferences,
    hydrateCartItemOrigins,
    getPendingBatchPayment,
    getBatchReasonMessage,
    buildReplaceTarget,
    isTargetReplaceable,
    matchesActiveBatchSelection,
    ACTIVE_BATCH_STATUSES,
} from '@/lib/checkoutBatchApi';
import { isAmbiguousBatchError, recoverPendingBatchPayment, startMultiOriginCheckout } from '@/lib/multiOriginCheckoutOrchestrator';

function normalizeBatchPreviewData(payload) {
    const quote = payload?.quote || payload;
    if (!quote || typeof quote !== 'object') return null;
    const totals = quote.totals || {};
    const groups = Array.isArray(quote.groups)
        ? quote.groups.map((g) => {
            const isDigital = g.groupKey === 'digital' || !g.shippingOriginId;
            const gTotals = g.totals || {};
            return {
                ...g,
                isDigital,
                originLabel: isDigital
                    ? 'اقلام دیجیتال / دوره‌ها'
                    : (g.shippingOriginLabel || g.shippingOriginId || 'مبدأ ارسال'),
                shippingAmountInNoor: Number(gTotals.shippingAmountInNoor ?? 0),
                quotedItems: Array.isArray(g.items) ? g.items : [],
            };
        })
        : [];
    return {
        route: payload?.route || 'Batch',
        quote,
        couponCode: quote.couponCode ?? null,
        addressVersion: quote.addressVersion ?? null,
        groups,
        originalTotalInNoor: Number(totals.originalTotalInNoor ?? 0),
        itemDiscountInNoor: Number(totals.itemDiscountInNoor ?? 0),
        couponDiscountInNoor: Number(totals.couponDiscountInNoor ?? 0),
        shippingAmountInNoor: Number(totals.shippingAmountInNoor ?? 0),
        priceInNoor: Number(totals.priceInNoor ?? 0),
    };
}

function formatBatchErrorWithLines(err, cartItems) {
    const base = getBatchReasonMessage(err?.code) || buyerFacingText(err?.message, err?.reason || err?.code) || 'خطا در فرآیند پرداخت. لطفاً مجدداً تلاش کنید.';
    const lines = Array.isArray(err?.lines) ? err.lines : [];
    if (lines.length === 0) return base;
    const itemTitles = new Map();
    for (const item of Array.isArray(cartItems) ? cartItems : []) {
        const extId = getCartItemExternalId(item);
        if (extId) itemTitles.set(String(extId).toLowerCase(), item.title || extId);
    }
    const details = lines
        .map((line) => {
            const key = String(line?.externalId || '').toLowerCase();
            const title = itemTitles.get(key) || line?.externalId || 'قلم سبد';
            if (typeof line?.availableQuantity === 'number') {
                return `«${title}» (موجودی: ${formatPrice(line.availableQuantity)})`;
            }
            return `«${title}»`;
        })
        .join('، ');
    return `${base} ${details}`;
}

function isAddressError(message) {
    if (typeof message !== 'string' || !message.trim()) return false;
    return (
        message.includes('شهر آدرس') ||
        message.includes('آدرس ارسال کامل نیست') ||
        message.includes('فهرست شهرها') ||
        message.includes('آدرس پروفایل') ||
        message.includes('نشانی باید حداقل')
    );
}

const SELF_RESERVATION_ERROR_TOKENS = new Set([
    'STOCK_UNAVAILABLE',
    'CART_STOCK_UNAVAILABLE',
    'OUT_OF_STOCK',
    'INSUFFICIENT_STOCK',
    'COUPON_INVALID',
    'CART_COUPON_INVALID',
    'COUPON_EXHAUSTED',
    'COUPON_USAGE_LIMIT',
    'COUPON_MAX_USAGE',
]);

function isPossibleSelfReservationError(error) {
    const code = String(error?.code || '').toUpperCase();
    const reason = String(error?.reason || '').toUpperCase();
    const lineReason = String(error?.lineError?.reason || '').toUpperCase();
    if (lineReason === 'SALE_STOPPED' || reason === 'SALE_STOPPED') return false;
    return SELF_RESERVATION_ERROR_TOKENS.has(code)
        || SELF_RESERVATION_ERROR_TOKENS.has(reason)
        || SELF_RESERVATION_ERROR_TOKENS.has(lineReason);
}

const SELF_RESERVATION_NOTICE = 'به دلیل وجود خرید فعال قبلی، موجودی یا کد تخفیف ممکن است موقتاً رزرو باشد. برای بررسی مجدد و ادامه، «بررسی و ادامه پرداخت» را بزنید.';

function isUnderReviewCart(data) {
    return Boolean(
        data?.isUnderReview ||
        data?.IsUnderReview ||
        data?.topUpStatus === 'UnderReview' ||
        data?.topUpStatus === 'Pending' ||
        data?.topUpStatus === 'Unresolved'
    );
}

function formatDeliveryAddressLine(address) {
    if (!address || typeof address !== 'object') return '';
    const province = typeof address.province === 'string' ? address.province.trim() : '';
    const city = typeof address.city === 'string' ? address.city.trim() : '';
    const fullAddress = typeof address.fullAddress === 'string' ? address.fullAddress.trim() : '';
    const parts = [];
    if (province && (!fullAddress.startsWith(province) || (city && city !== province))) {
        parts.push(province);
    }
    if (city && city !== province && !fullAddress.startsWith(city)) {
        parts.push(city);
    }
    if (fullAddress) {
        parts.push(fullAddress);
    }
    return parts.join('، ');
}

function canonicalItemSignatures(items) {
    if (!Array.isArray(items)) return [];
    return items.map((item) => {
        const rawType = String(item.itemType || item.type || 'course').toLowerCase();
        const type = rawType === 'coursechapter' || rawType === 'course_chapter' || rawType === 'chapter'
            ? 'course_chapter'
            : rawType === 'product' ? 'product' : 'course';
        const externalId = String(item.externalItemId || item.externalId || item.externalCourseId || '').trim();
        const quantity = typeof item.quantity === 'number' && item.quantity > 0 ? item.quantity : 1;
        return `${type}:${externalId}:${quantity}`;
    }).sort();
}

function profileAddressVersion(hasPhysicalProducts, address) {
    if (!hasPhysicalProducts) return null;
    return typeof address?.addressVersion === 'string' && address.addressVersion.trim()
        ? address.addressVersion.trim()
        : null;
}

function addressIdentity(address) {
    if (!address || typeof address !== 'object') return null;
    const link = address.cityLink;
    const text = (value) => (typeof value === 'string' ? value.trim() : '');
    const postal = address.postalCode == null ? null : text(String(address.postalCode)) || null;
    return JSON.stringify([
        text(link?.documentId || (typeof link === 'string' ? link : '')),
        text(link?.province?.name) || text(address.province),
        text(link?.name) || text(address.city),
        postal,
        text(address.fullAddress),
        text(address.recipientName),
        text(address.recipientPhone),
    ]);
}

function matchesActiveCartSelection(cart, parsedItems, couponCode, hasPhysicalProducts, userAddress) {
    if (!cart || typeof cart !== 'object') return false;
    const cartSigs = canonicalItemSignatures(cart.items || cart.courses);
    const localSigs = canonicalItemSignatures(parsedItems);
    if (cartSigs.length !== localSigs.length || cartSigs.some((sig, idx) => sig !== localSigs[idx])) {
        return false;
    }
    const cartCoupon = cart.couponCode?.trim().toUpperCase() || null;
    const localCoupon = couponCode?.trim().toUpperCase() || null;
    if (cartCoupon !== localCoupon) return false;
    if (!hasPhysicalProducts) return true;
    if (!userAddress || !cart.shippingAddress) return false;
    if (cart.addressVersion && userAddress.addressVersion) {
        return cart.addressVersion === userAddress.addressVersion;
    }
    const norm = (val) => (typeof val === 'string' ? val.trim() : '');
    const normPostal = (val) => (val == null || val === '' ? null : String(val).trim());
    return norm(cart.shippingAddress.province) === norm(userAddress.province || userAddress.cityLink?.province?.name) &&
        norm(cart.shippingAddress.city) === norm(userAddress.city || userAddress.cityLink?.name) &&
        normPostal(cart.shippingAddress.postalCode) === normPostal(userAddress.postalCode) &&
        norm(cart.shippingAddress.fullAddress) === norm(userAddress.fullAddress) &&
        norm(cart.shippingAddress.recipientName) === norm(userAddress.recipientName) &&
        norm(cart.shippingAddress.recipientPhone) === norm(userAddress.recipientPhone);
}

/**
 * صفحه سبد خرید
 * نمایش لیست کامل اقلام سبد خرید با قابلیت مدیریت تعداد و مشاهده فاکتور نهایی
 * 
 * ویژگی‌ها:
 * - جداسازی محصولات و دوره‌ها
 * - کنترلر تعداد برای محصولات
 * - حذف آیتم‌ها
 * - سیستم پیشرفته و امن کد تخفیف
 * - نمایش خلاصه سفارش در Sidebar
 * - Empty state برای سبد خالی
 * - Hydration safe
 */
export default function CartPage() {
    /**
     * Hydration Fix
     * برای جلوگیری از مشکل عدم تطابق سرور و کلاینت
     * تا زمانی که کامپوننت mount نشده، چیزی نمایش نمی‌دهیم
     */
    const [isHydrated, setIsHydrated] = useState(false);
    const router = useRouter();
    const { data: session, status } = useSession();
    const openAuthModal = useAuthStore((state) => state.openAuthModal);
    const orders = useAccountOrderItems();

    const [isProcessing, setIsProcessing] = usePaymentProcessing();
    const [processingPhase, setProcessingPhase] = useState(null);
    const [errorMessage, setErrorMessage] = useState(null);
    const [isCheckingVpn, setIsCheckingVpn] = useState(false);
    const [checkoutPreview, setCheckoutPreview] = useState(null);
    const [previewRevision, setPreviewRevision] = useState(0);
    const [walletPreview, setWalletPreview] = useState(null);
    const paymentLock = useRef(false);
    const walletRequest = useRef(0);

    useEffect(() => {
        setIsHydrated(true);
        const handlePageShow = () => {
            paymentLock.current = false;
            setIsProcessing(false);
            setProcessingPhase(null);
            // بازگشت از درگاه فقط خواندنی است و نشانهٔ ناموفق‌بودن پرداخت نیست.
            setPreviewRevision((rev) => rev + 1);
        };
        window.addEventListener('pageshow', handlePageShow);
        return () => window.removeEventListener('pageshow', handlePageShow);
    }, [setIsProcessing]);

    // دریافت داده‌ها و توابع از Store
    const items = useCartStore((state) => state.items);
    const courseCartRevision = useCartStore((state) => state.courseCartRevision);
    const updateQuantity = useCartStore((state) => state.updateQuantity);
    const removeItem = useCartStore((state) => state.removeItemManually);
    const appliedCoupon = useCartStore((state) => state.appliedCoupon);
    const totalPrice = useCartStore(selectTotalPrice);
    const couponDiscount = useCartStore(selectCouponDiscount);
    const couponPending = useCartStore(selectCouponPending);
    const itemLevelDiscount = useCartStore(selectItemLevelDiscount);
    const deductedAmount = useCartStore(selectDeductedAmount);
    const finalTotalPrice = useCartStore(selectFinalTotalPrice);
    const itemsCount = useCartStore(selectItemsCount);
    const removalError = useCartStore((state) => state.removalError);

    // اقلام دوره‌ای که کاربر قبلاً مالک آن‌ها شده است (برای جلوگیری از خرید مجدد)
    const ownedCartItems = (status === 'authenticated')
        ? items.filter((item) => isCartItemPurchasedByUser(item, { session, orders }))
        : [];
    const hasOwnedCartItems = ownedCartItems.length > 0;

    // آیا محصول فیزیکی نیازمند آدرس پستی در سبد وجود دارد؟
    const hasPhysicalProducts = items.some((item) => item.type === 'product');
    const [addressProfile, setAddressProfile] = useState(null);
    const [addressRefresh, setAddressRefresh] = useState(0);
    const addressOwnerKey = JSON.stringify([session?.user?.id, session?.user?.jwt]);
    const addressReadKey = JSON.stringify([addressOwnerKey, addressRefresh]);
    const addressOwnerRef = useRef(addressOwnerKey);
    addressOwnerRef.current = addressOwnerKey;
    const savedAddressRef = useRef(null);
    const addressReadPending = hasPhysicalProducts && status === 'authenticated' && addressProfile?.key !== addressReadKey;
    const addressReadError = hasPhysicalProducts && status === 'authenticated' && addressProfile?.key === addressReadKey && addressProfile.error;
    const userAddress = addressProfile?.key === addressReadKey ? addressProfile.address : null;
    const [isAddressModalOpen, setIsAddressModalOpen] = useState(false);
    const [addressForEdit, setAddressForEdit] = useState(null);
    const [addressModalMode, setAddressModalMode] = useState('edit');
    const [activeBatch, setActiveBatch] = useState(null);
    const [activeCart, setActiveCart] = useState(null);
    const [isCancellingBatch, setIsCancellingBatch] = useState(false);
    const [pendingReadyBatch, setPendingReadyBatch] = useState(null);
    const routeSelectionKey = JSON.stringify([addressOwnerKey, items.filter(item => item.type === 'product')
        .map(item => String(getCartItemExternalId(item) || item.id || '')).sort()]);
    const [serverRoute, setServerRoute] = useState(null);
    const confirmedRoute = serverRoute?.key === routeSelectionKey ? serverRoute.batch : null;
    const setServerBatchRoute = batch => setServerRoute({ key: routeSelectionKey, batch });
    const { groups: cartGroups, isMultiGroup: localIsMultiGroup } = groupCartItems(items);
    const isMultiGroup = confirmedRoute ?? localIsMultiGroup;
    const openAddressModal = (mode = 'edit') => {
        if (addressReadPending || addressReadError) return;
        setAddressForEdit({ ownerKey: addressOwnerKey, address: userAddress });
        setAddressModalMode(mode);
        setIsAddressModalOpen(true);
    };
    useEffect(() => {
        setIsAddressModalOpen(false);
        if (savedAddressRef.current?.ownerKey !== addressOwnerKey) savedAddressRef.current = null;
    }, [addressOwnerKey]);

    const physicalItemIdsKey = items
        .filter((item) => item.type === 'product')
        .map((item) => String(getCartItemExternalId(item) || item.id || ''))
        .sort()
        .join('|');

    // هیدراتاسیون مبدأ ارسال کالاهای سبد برای سبدهای قدیمی و تشخیص تغییر مبدأ توسط ادمین
    useEffect(() => {
        if (!hasPhysicalProducts || typeof fetch !== 'function') return;
        const controller = new AbortController();
        hydrateCartItemOrigins(items, controller.signal)
            .then((origins) => {
                if (!controller.signal.aborted && origins && Object.keys(origins).length > 0) {
                    useCartStore.getState().syncItemOrigins?.(origins);
                }
            })
            .catch(() => {});
        return () => controller.abort();
    }, [hasPhysicalProducts, physicalItemIdsKey]);

    // بررسی وجود دسته تسویه فعال از API بای‌مانی (فقط خواندنی)
    useEffect(() => {
        if (status !== 'authenticated' || !session?.user?.jwt || typeof fetch !== 'function') {
            setActiveBatch(null);
            setActiveCart(null);
            return;
        }
        const controller = new AbortController();
        getActiveCheckoutBatch(controller.signal)
            .then((batch) => {
                if (controller.signal.aborted) return;
                if (batch?.batchId && ACTIVE_BATCH_STATUSES.has(batch.status)) {
                    setActiveBatch(batch);
                } else {
                    setActiveBatch(null);
                }
            })
            .catch(() => {});
        return () => controller.abort();
    }, [status, session?.user?.jwt, previewRevision]);

    const handleCancelActiveBatch = async () => {
        if (!activeBatch?.batchId || isCancellingBatch) return;
        setIsCancellingBatch(true);
        setErrorMessage(null);
        try {
            await cancelCheckoutBatch(activeBatch.batchId);
            clearStoredBatchReferences(activeBatch.batchId);
            setActiveBatch(null);
            setPendingReadyBatch(null);
            setPreviewRevision((rev) => rev + 1);
        } catch (err) {
            setErrorMessage(buyerFacingText(err?.message, err?.code) || 'انصراف از خرید قبلی ممکن نیست.');
        } finally {
            setIsCancellingBatch(false);
        }
    };

    // دریافت آدرس کاربر از پروفایل در صورت وجود کالای فیزیکی در سبد
    useEffect(() => {
        if (!hasPhysicalProducts || status !== 'authenticated' || typeof fetch !== 'function') {
            setAddressProfile(null);
            return;
        }
        const controller = new AbortController();
        fetch('/api/profile?include=address', { cache: 'no-store', signal: controller.signal })
            .then((res) => {
                if (!res.ok) throw new Error('profile unavailable');
                return res.json();
            })
            .then((data) => {
                if (controller.signal.aborted) return;
                if (!data || !Object.prototype.hasOwnProperty.call(data, 'address')) {
                    throw new Error('profile address unavailable');
                }
                const address = data.address ?? null;
                const expected = savedAddressRef.current;
                if (expected?.ownerKey === addressOwnerKey) {
                    if (!profileAddressVersion(true, address) || addressIdentity(address) !== expected.identity) {
                        throw new Error('saved address not yet confirmed');
                    }
                    savedAddressRef.current = null;
                }
                setAddressProfile({ key: addressReadKey, address });
            })
            .catch(() => {
                if (!controller.signal.aborted) setAddressProfile({ key: addressReadKey, error: true, address: null });
            });
        return () => {
            controller.abort();
        };
    }, [hasPhysicalProducts, status, addressReadKey, addressOwnerKey]);

    const reloadAddress = () => setAddressRefresh((value) => value + 1);

    // سبد خرید یکپارچه نوری (دوره، فصل و کالای فیزیکی)
    const isCartEligible = items.length > 0 && items.every(item => item.type === 'course' || item.type === 'chapter' || item.type === 'product');
    const itemsKey = JSON.stringify(items.map(item => ({
        externalId: getCartItemExternalId(item),
        type: item.type === 'chapter' ? 'course_chapter' : item.type,
        quantity: item.quantity || 1,
    })));
    const couponCode = appliedCoupon?.code || null;
    const previewKey = JSON.stringify([session?.user?.id, session?.user?.jwt, itemsKey, couponCode, courseCartRevision, previewRevision, isMultiGroup, hasPhysicalProducts ? (userAddress?.addressVersion ?? null) : null, hasPhysicalProducts ? addressReadKey : null]);
    const preview = checkoutPreview?.key === previewKey ? checkoutPreview : null;
    const addressQuoteMismatch = Boolean(hasPhysicalProducts && profileAddressVersion(true, userAddress) &&
        preview?.data && preview.data.status !== 'Paid' && preview.data.addressVersion !== userAddress.addressVersion);
    const isPendingReadyCurrent = Boolean(pendingReadyBatch && pendingReadyBatch.key === (preview?.key ?? null));
    const deliveryAddress = quotedShippingAddress(preview?.data, userAddress);
    const shippingOriginName = quotedShippingOriginText(preview?.data);
    const hasAddressPreviewError = hasPhysicalProducts && isAddressError(preview?.error);
    const hasAddressPaymentError = hasPhysicalProducts && isAddressError(errorMessage);
    const hasSavedAddressText = Boolean(deliveryAddress?.fullAddress || userAddress?.fullAddress);
    const addressActionLabel = hasSavedAddressText ? 'ویرایش آدرس' : 'ثبت آدرس';
    const addressNoticeTitle = hasSavedAddressText
        ? 'آدرس تحویل نیاز به تکمیل یا ویرایش دارد'
        : 'آدرس تحویل ثبت نشده است';
    const addressNoticeText = hasSavedAddressText
        ? 'برای محاسبه دقیق هزینه ارسال و ثبت سفارش، لطفاً آدرس خود را ویرایش کرده و شهر را از فهرست انتخاب کنید.'
        : 'برای محاسبه هزینه ارسال و ادامه خرید، ابتدا آدرس تحویل سفارش خود را ثبت کنید.';
    const hasLegacyChapter = items.some(item => item.type === 'chapter' && !item.integrationId && !item.externalCourseId);
    const hasMissingExternalId = items.some((item) => !getCartItemExternalId(item));
    const hasInvalidCartItems = isCartEligible && (hasLegacyChapter || hasMissingExternalId);
    const isPreviewLoading = isCartEligible && status === 'authenticated' && !preview && !addressReadError;
    const isCurrentWallet = Boolean(walletPreview && session?.user?.jwt && walletPreview.jwt === session.user.jwt);
    const previewServerBalance = typeof preview?.data?.balanceInNoor === 'number' && Number.isFinite(preview.data.balanceInNoor)
        ? preview.data.balanceInNoor
        : null;
    const balance = isCurrentWallet && walletPreview.status === 'ready'
        ? walletPreview.balance
        : previewServerBalance;
    const isWalletLoading = Boolean(
        isCartEligible &&
        status === 'authenticated' &&
        !isCurrentWallet &&
        previewServerBalance == null
    );
    const effectivePrice = preview?.data?.priceInNoor != null ? Number(preview.data.priceInNoor) : finalTotalPrice;
    const shortfall = preview?.data?.shortfallInNoor != null
        ? Number(preview.data.shortfallInNoor)
        : (balance == null || !preview?.data ? null : Math.ceil(Math.max(0, effectivePrice - balance)));
    const needsOnlinePayment = shortfall != null && shortfall > 0;
    const isAwaitingTopUp = preview?.data?.status === 'AwaitingTopUp';
    const isCartUnderReview = isUnderReviewCart(preview?.data);
    const isRetryOnlineCart = isAwaitingTopUp || isCartUnderReview;
    const isCartPaid = preview?.data?.status === 'Paid';
    const willPayOnline = effectivePrice > 0 && (needsOnlinePayment || isRetryOnlineCart);
    const hasSufficientNoor = Boolean(
        isCartEligible &&
        status === 'authenticated' &&
        preview?.data &&
        !isCartPaid &&
        effectivePrice > 0 &&
        balance != null &&
        !willPayOnline
    );
    const reviewNoticeText = useReviewNoticeText(isCartUnderReview);
    const currentPreviewKey = useRef(previewKey);
    const pendingBatchRetryRef = useRef(null);
    const lastAttemptCartIdRef = useRef(null);
    const conflictRefreshSeqRef = useRef(0);
    currentPreviewKey.current = previewKey;
    useEffect(() => {
        currentPreviewKey.current = previewKey;
        return () => { currentPreviewKey.current = null; };
    }, [previewKey]);

    const batchSelectionSignature = JSON.stringify([
        session?.user?.id ?? null,
        itemsKey,
        couponCode ?? null,
        hasPhysicalProducts ? (userAddress?.addressVersion ?? null) : null,
    ]);
    useEffect(() => {
        if (pendingBatchRetryRef.current && pendingBatchRetryRef.current.selectionKey !== batchSelectionSignature) {
            pendingBatchRetryRef.current = null;
        }
    }, [batchSelectionSignature]);

    useEffect(() => {
        setErrorMessage(null);
    }, [previewKey]);

    useEffect(() => {
        if (!willPayOnline && errorMessage?.includes('فیلترشکن')) {
            setErrorMessage(null);
        }
    }, [willPayOnline, errorMessage]);

    useEffect(() => {
        if (!isCartEligible || status !== 'authenticated' || !session?.user?.jwt) return;
        let active = true;
        const requestId = ++walletRequest.current;
        const jwt = session.user.jwt;
        getWalletBalanceWithByeMoney({ jwt }).then(result => {
            if (!active || walletRequest.current !== requestId) return;
            if (result.success) {
                setWalletPreview({ jwt, status: 'ready', balance: Number(result.balance ?? 0) });
            } else {
                setWalletPreview({ jwt, status: 'unavailable', balance: null });
            }
        }).catch(() => {
            if (active && walletRequest.current === requestId) {
                setWalletPreview({ jwt, status: 'unavailable', balance: null });
            }
        });
        return () => { active = false; };
    }, [isCartEligible, status, session?.user?.jwt, previewRevision]);

    useEffect(() => {
        if (!isCartEligible || status !== 'authenticated' || !session?.user?.jwt) return;
        const handleLightUpdated = (event) => {
            if (paymentLock.current) return;
            const nextBalance = event?.detail?.balance;
            if (nextBalance != null && Number.isFinite(Number(nextBalance))) {
                setWalletPreview({ jwt: session.user.jwt, status: 'ready', balance: Number(nextBalance) });
            }
            setPreviewRevision((rev) => rev + 1);
        };
        window.addEventListener('light-updated', handleLightUpdated);
        return () => window.removeEventListener('light-updated', handleLightUpdated);
    }, [isCartEligible, status, session?.user?.jwt]);

    useEffect(() => {
        if (!isCartEligible || status !== 'authenticated') return;
        if (addressReadPending || addressReadError) return;
        if (!session?.user?.jwt) {
            setCheckoutPreview({ key: previewKey, error: 'نشست شما معتبر نیست. لطفاً دوباره وارد حساب شوید.' });
            return;
        }
        const legacyChapter = items.find(item => item.type === 'chapter' && !item.integrationId && !item.externalCourseId);
        if (legacyChapter) {
            setCheckoutPreview({
                key: previewKey,
                error: `شناسهٔ فصل «${legacyChapter.title || 'انتخاب‌شده'}» قدیمی است؛ لطفاً این قلم را از سبد حذف کرده و مجدداً از صفحهٔ دوره انتخاب کنید.`
            });
            return;
        }
        const parsedItems = JSON.parse(itemsKey);
        if (parsedItems.some(i => !i.externalId)) {
            setCheckoutPreview({ key: previewKey, error: 'شناسه اقلام سبد معتبر نیست. لطفاً آن را حذف و دوباره اضافه کنید.' });
            return;
        }
        const controller = new AbortController();
        const runSingleCartPreview = () => {
            const addressVersion = profileAddressVersion(hasPhysicalProducts, userAddress);
            const existingId = getExistingCourseCartId(session.user.id, null, couponCode, courseCartRevision, parsedItems, addressVersion);
            let currentActiveCart = activeCart;
            let currentActiveBatch = activeBatch;
            const loadPreview = async () => {
                if (existingId) {
                    try {
                        const existing = await getCourseCart(existingId, session.user.jwt, controller.signal);
                        if (['Paid', 'AwaitingTopUp'].includes(existing.status) || existing.isUnderReview || existing.topUpStatus === 'UnderReview' ||
                            (existing.status === 'Ready' && new Date(existing.expiresAtUtc).getTime() > Date.now() &&
                                matchesActiveCartSelection(existing, parsedItems, couponCode, hasPhysicalProducts, userAddress))) {
                            return existing;
                        }
                    } catch (error) {
                        if (controller.signal.aborted || error.code !== 'CART_NOT_FOUND') throw error;
                    }
                }
                if (typeof getActiveCourseCart === 'function') {
                    try {
                        const active = await getActiveCourseCart(session.user.jwt, controller.signal, session.user.id);
                        currentActiveCart = active && ['Preparing', 'Ready', 'AwaitingTopUp'].includes(active.status) ? active : null;
                        if (!controller.signal.aborted) {
                            setActiveCart(currentActiveCart);
                        }
                        if (active && matchesActiveCartSelection(active, parsedItems, couponCode, hasPhysicalProducts, userAddress)) {
                            const isReusableReady = active.status === 'Ready' && new Date(active.expiresAtUtc).getTime() > Date.now();
                            if (isReusableReady || active.status === 'AwaitingTopUp') {
                                adoptActiveCourseCart?.(session.user.id, active, parsedItems, couponCode, courseCartRevision, addressVersion);
                                return active;
                            }
                        }
                    } catch (error) {
                        if (controller.signal.aborted) throw error;
                    }
                }
                // پیش‌نمایش و تغییر آدرس فقط خواندنی هستند؛ جایگزینی رزرو فعال فقط با اقدام صریح پرداخت انجام می‌شود.
                return previewCourseCart({ items: parsedItems, couponCode }, session.user.jwt, controller.signal,
                    hasPhysicalProducts ? JSON.stringify([addressReadKey, addressVersion]) : null);
            };
            return loadPreview()
                .then(data => {
                    if (controller.signal.aborted) return;
                    const isUnderReview = isUnderReviewCart(data);
                    if (couponCode && !['Failed', 'Expired'].includes(data.status)) {
                        useCartStore.getState().applyCoupon({ code: couponCode,
                            discountAmount: data.couponDiscountInNoor, awaitingQuote: false });
                    }
                    if (['Failed', 'Expired'].includes(data.status) && !isUnderReview) {
                        setCheckoutPreview({ key: previewKey, error: 'پرداخت سبد تکمیل نشده است. برای بررسی امکان پرداخت مجدد روی همین سبد، بررسی دوباره را بزنید.' });
                    } else setCheckoutPreview({
                        key: previewKey,
                        data: data && typeof data === 'object'
                            ? { ...data, shippingRuleLabel: buyerFacingText(data.shippingRuleLabel) }
                            : data,
                    });
                })
                .catch(async error => {
                    if (controller.signal.aborted) return;
                    if (error?.reason === 'MULTIPLE_ORIGINS') {
                        setServerBatchRoute(true);
                        return;
                    }
                    if (!currentActiveBatch && isPossibleSelfReservationError(error) && typeof getActiveCheckoutBatch === 'function') {
                        try {
                            const fetchedBatch = await getActiveCheckoutBatch(controller.signal);
                            currentActiveBatch = fetchedBatch?.batchId && ACTIVE_BATCH_STATUSES.has(fetchedBatch.status) ? fetchedBatch : null;
                            if (!controller.signal.aborted) {
                                setActiveBatch(currentActiveBatch);
                            }
                        } catch {
                            if (controller.signal.aborted) return;
                        }
                    }
                    if (controller.signal.aborted) return;
                    const activeTarget = currentActiveBatch || currentActiveCart;
                    const possibleSelfReservation = isTargetReplaceable(activeTarget) && isPossibleSelfReservationError(error);
                    const message = possibleSelfReservation
                        ? SELF_RESERVATION_NOTICE
                        : (error.lines?.length ? formatBatchErrorWithLines(error, items) : buyerFacingText(error.message, error.reason || error.code));
                    if (couponCode && !possibleSelfReservation) {
                        useCartStore.setState({ appliedCoupon: null, couponError: message });
                    }
                    setCheckoutPreview({ key: previewKey, error: message, possibleSelfReservation });
                });
        };
        if (isMultiGroup) {
            let currentActiveBatch = activeBatch;
            let currentActiveCart = activeCart;
            const loadMultiGroupPreview = async () => {
                try {
                    const fetched = await getActiveCheckoutBatch(controller.signal);
                    if (!controller.signal.aborted) {
                        currentActiveBatch = fetched?.batchId && ACTIVE_BATCH_STATUSES.has(fetched.status) ? fetched : null;
                        setActiveBatch(currentActiveBatch);
                    }
                } catch {
                    if (controller.signal.aborted) return null;
                }
                if (!currentActiveBatch && typeof getActiveCourseCart === 'function') {
                    try {
                        const fetchedCart = await getActiveCourseCart(session.user.jwt, controller.signal, session.user.id);
                        if (!controller.signal.aborted) {
                            currentActiveCart = fetchedCart && ['Preparing', 'Ready', 'AwaitingTopUp'].includes(fetchedCart.status) ? fetchedCart : null;
                            setActiveCart(currentActiveCart);
                        }
                    } catch {
                        if (controller.signal.aborted) return null;
                    }
                }
                if (
                    currentActiveBatch &&
                    ['Ready', 'AwaitingTopUp', 'Finalizing'].includes(currentActiveBatch.status) &&
                    matchesActiveBatchSelection(currentActiveBatch, parsedItems, couponCode, hasPhysicalProducts, userAddress)
                ) {
                    const notExpired = currentActiveBatch.status !== 'Ready' ||
                        !currentActiveBatch.expiresAtUtc ||
                        new Date(currentActiveBatch.expiresAtUtc).getTime() > Date.now();
                    if (notExpired) {
                        const reused = normalizeBatchPreviewData({ route: 'Batch', quote: currentActiveBatch.quote });
                        if (reused) {
                            return {
                                reusedBatch: currentActiveBatch,
                                data: {
                                    ...reused,
                                    status: currentActiveBatch.status,
                                    batchId: currentActiveBatch.batchId,
                                    quoteVersion: currentActiveBatch.quoteVersion,
                                    topUpRequestId: currentActiveBatch.topUpRequestId ?? null,
                                    topUpStatus: currentActiveBatch.topUpStatus ?? null,
                                    isExceptionalConfirmation: Boolean(currentActiveBatch.isExceptionalConfirmation),
                                },
                            };
                        }
                    }
                }
                const payload = await previewCheckoutBatch({ items: parsedItems, couponCode }, controller.signal);
                return { payload };
            };
            loadMultiGroupPreview()
                .then((result) => {
                    if (controller.signal.aborted || !result) return;
                    if (result.reusedBatch && result.data) {
                        if (result.reusedBatch.status === 'Ready') {
                            setPendingReadyBatch({ key: previewKey, batch: result.reusedBatch });
                        }
                        if (couponCode) {
                            useCartStore.getState().applyCoupon({
                                code: couponCode,
                                discountAmount: result.data.couponDiscountInNoor,
                                awaitingQuote: false,
                            });
                        }
                        setCheckoutPreview({ key: previewKey, data: result.data });
                        return;
                    }
                    const payload = result.payload;
                    if (payload?.route === 'Cart') {
                        setServerBatchRoute(false);
                        return;
                    }
                    const data = normalizeBatchPreviewData(payload);
                    if (!data) {
                        setCheckoutPreview({ key: previewKey, error: 'پاسخ پیش‌نمایش سبد معتبر نیست.' });
                        return;
                    }
                    if (couponCode) {
                        useCartStore.getState().applyCoupon({
                            code: couponCode,
                            discountAmount: data.couponDiscountInNoor,
                            awaitingQuote: false,
                        });
                    }
                    setCheckoutPreview({ key: previewKey, data });
                })
                .catch((error) => {
                    if (controller.signal.aborted) return;
                    const activeTarget = currentActiveBatch || currentActiveCart;
                    const possibleSelfReservation = isTargetReplaceable(activeTarget) && isPossibleSelfReservationError(error);
                    const message = possibleSelfReservation
                        ? SELF_RESERVATION_NOTICE
                        : formatBatchErrorWithLines(error, items);
                    if (couponCode && error?.code === 'COUPON_INVALID' && !possibleSelfReservation) {
                        useCartStore.setState({ appliedCoupon: null, couponError: message });
                    }
                    setCheckoutPreview({ key: previewKey, error: message, possibleSelfReservation });
                });
            return () => controller.abort();
        }
        runSingleCartPreview();
        return () => controller.abort();
    }, [isCartEligible, itemsKey, couponCode, session?.user?.jwt, status, previewKey, isMultiGroup, addressReadPending, addressReadError]);

    /**
     * شروع پرداخت برای سبد یکپارچه نوری
     */
    const handleStartPayment = async () => {
        if (addressReadPending || addressReadError || addressQuoteMismatch) return;
        if (paymentLock.current) return;
        paymentLock.current = true;
        const paymentKey = previewKey;
        const candidateAddress = userAddress;
        const needsAddressPrompt = hasPhysicalProducts && (
            !candidateAddress ||
            !isFullAddressLongEnough(candidateAddress.fullAddress) ||
            !candidateAddress.recipientName?.trim() ||
            !profileAddressVersion(true, candidateAddress)
        );
        const initialPhase = preview?.data?.status === 'Paid'
            ? 'redirecting'
            : preview?.error
                ? 'checking_cart'
                : needsAddressPrompt
                    ? 'checking_address'
                    : effectivePrice === 0
                        ? 'free'
                        : willPayOnline
                            ? 'gateway'
                            : balance == null
                                ? 'checking_balance'
                                : 'wallet';
        setProcessingPhase(initialPhase);
        setIsProcessing(true);
        if (errorMessage && errorMessage.includes('فیلترشکن')) {
            invalidatePaymentConnection();
        }
        setErrorMessage(null);
        try {
            if (status === 'authenticated' && getPendingBatchPayment(session.user.id) && await recoverPendingBatchPayment(session.user.id, router)) return;
            if (status === 'authenticated' && hasOwnedCartItems) {
                const firstOwned = ownedCartItems[0];
                const itemName = firstOwned?.title || 'انتخاب‌شده';
                throw new Error(`دورهٔ «${itemName}» قبلاً توسط شما خریداری شده است و امکان پرداخت مجدد آن وجود ندارد. لطفاً این قلم را از سبد خرید حذف کنید.`);
            }

            if (isCartEligible) {
                if (preview?.data?.status === 'Paid') {
                    setProcessingPhase('redirecting');
                    router.push('/checkout/result?source=noor&cartId=' + encodeURIComponent(preview.data.cartId));
                    return;
                }
                if (!preview || !session?.user?.jwt) throw new Error('ابتدا منتظر بررسی قیمت سبد بمانید.');
                const parsedItems = JSON.parse(itemsKey);
                if (parsedItems.some(i => !i.externalId)) {
                    throw new Error('شناسهٔ اقلام در سبد معتبر نیست. لطفاً آن را حذف کرده و مجدداً انتخاب کنید.');
                }

                // اگر کالای فیزیکی در سبد است، ابتدا کنترل وجود آدرس کامل بدون ساخت رزرو
                let paymentAddress = null;
                if (hasPhysicalProducts) {
                    const addr = userAddress;
                    if (!addr || !isFullAddressLongEnough(addr.fullAddress) || !addr.recipientName?.trim() || !profileAddressVersion(true, addr)) {
                        paymentLock.current = false;
                        setIsProcessing(false);
                        setProcessingPhase(null);
                        openAddressModal('checkout');
                        return;
                    }
                    paymentAddress = addr;
                }

                if (isMultiGroup) {
                    lastAttemptCartIdRef.current = null;
                    const payOnlineMulti = effectivePrice > 0 && needsOnlinePayment;
                    const readyBatch = pendingReadyBatch?.key === paymentKey ? pendingReadyBatch.batch : null;
                    const activeTarget = activeBatch || activeCart;
                    const matchesActiveBatch = Boolean(
                        activeBatch &&
                        matchesActiveBatchSelection(activeBatch, parsedItems, couponCode, hasPhysicalProducts, paymentAddress),
                    );
                    const isReplaceableMatchingAwaitingTopUp = Boolean(
                        matchesActiveBatch &&
                        activeBatch.status === 'AwaitingTopUp' &&
                        isTargetReplaceable(activeBatch),
                    );
                    if (
                        matchesActiveBatch &&
                        ['Preparing', 'AwaitingTopUp', 'Finalizing'].includes(activeBatch.status) &&
                        !isReplaceableMatchingAwaitingTopUp
                    ) {
                        setProcessingPhase('redirecting');
                        router.push(`/checkout/result?source=noor&batchId=${encodeURIComponent(activeBatch.batchId)}`);
                        return;
                    }
                    const currentSelectionKey = JSON.stringify([
                        session.user.id ?? null,
                        itemsKey,
                        couponCode ?? null,
                        profileAddressVersion(hasPhysicalProducts, paymentAddress),
                    ]);
                    const retryAttempt = !readyBatch &&
                        pendingBatchRetryRef.current?.selectionKey === currentSelectionKey
                        ? pendingBatchRetryRef.current
                        : null;
                    let replaceTarget = retryAttempt?.replaceTarget ?? null;
                    let batchIdOverride = retryAttempt?.batchId ?? null;
                    if (!readyBatch && !retryAttempt && activeTarget) {
                        const isDifferentBatch = Boolean(activeBatch && !matchesActiveBatch);
                        const isActiveCartToBatch = Boolean(!activeBatch && activeCart);
                        if (isDifferentBatch || isActiveCartToBatch || isReplaceableMatchingAwaitingTopUp) {
                            if (!isTargetReplaceable(activeTarget)) {
                                if (activeBatch?.batchId) {
                                    setProcessingPhase('redirecting');
                                    router.push(`/checkout/result?source=noor&batchId=${encodeURIComponent(activeBatch.batchId)}`);
                                    return;
                                }
                                throw new Error('پرداخت قبلی شما در حال بررسی یا نهایی‌سازی است. لطفاً وضعیت آن را در صفحه نتیجه پیگیری کنید.');
                            }
                            replaceTarget = buildReplaceTarget(activeTarget);
                            if (!replaceTarget) {
                                throw new Error('نسخه خرید فعال در دسترس نیست. لطفاً وضعیت سبد را دوباره بررسی کنید.');
                            }
                        }
                    }
                    if (!retryAttempt) {
                        pendingBatchRetryRef.current = null;
                    }
                    setProcessingPhase(effectivePrice === 0 ? 'free' : payOnlineMulti ? 'gateway' : 'wallet');
                    let outcome;
                    try {
                        outcome = await startMultiOriginCheckout({
                            userId: session.user.id,
                            items: parsedItems,
                            couponCode,
                            previewQuote: preview.data?.quote || null,
                            readyBatch,
                            replaceTarget,
                            batchIdOverride,
                            forceFreshBatchId: Boolean(replaceTarget && !batchIdOverride),
                            router,
                            payOnline: payOnlineMulti,
                            onStageChange: (stage) => {
                                if (currentPreviewKey.current === paymentKey) {
                                    setProcessingPhase(stage);
                                }
                            },
                        });
                    } catch (batchErr) {
                        if (batchErr?.ambiguous || isAmbiguousBatchError(batchErr)) {
                            if (batchErr?.batchId) {
                                pendingBatchRetryRef.current = {
                                    selectionKey: currentSelectionKey,
                                    batchId: batchErr.batchId,
                                    replaceTarget,
                                };
                            }
                        } else {
                            pendingBatchRetryRef.current = null;
                        }
                        throw batchErr;
                    }
                    pendingBatchRetryRef.current = null;
                    if (currentPreviewKey.current !== paymentKey) return;
                    if (outcome?.quoteChanged && outcome.batch) {
                        setActiveBatch(outcome.batch);
                        setActiveCart(null);
                        setPendingReadyBatch({ key: paymentKey, batch: outcome.batch });
                        const updatedPreview = normalizeBatchPreviewData({
                            route: 'Batch',
                            quote: outcome.batch.quote,
                        });
                        if (updatedPreview) {
                            setCheckoutPreview({ key: paymentKey, data: updatedPreview });
                            if (couponCode) {
                                useCartStore.getState().applyCoupon({
                                    code: couponCode,
                                    discountAmount: updatedPreview.couponDiscountInNoor,
                                    awaitingQuote: false,
                                });
                            }
                        }
                        setErrorMessage('قیمت، تخفیف یا هزینه ارسال تغییر کرده است. مبلغ به‌روزشده را بررسی کنید و برای تأیید دوباره دکمه پرداخت را بزنید.');
                        return;
                    }
                    if (outcome?.terminal && outcome.batch) {
                        setPendingReadyBatch(null);
                        setActiveBatch(null);
                        setErrorMessage(
                            getBatchReasonMessage(outcome.batch.reasonCode) ||
                            'این درخواست خرید بسته شده است. لطفاً سبد را بررسی و دوباره تلاش کنید.'
                        );
                        setPreviewRevision((rev) => rev + 1);
                        return;
                    }
                    return;
                }

                const externalCourseIds = parsedItems
                    .filter(i => i.type === 'course' || i.type === 'course_chapter')
                    .map(i => i.externalId);
                const nextCartId = getCourseCartId(
                    session.user.id,
                    externalCourseIds,
                    couponCode,
                    courseCartRevision,
                    parsedItems,
                    profileAddressVersion(hasPhysicalProducts, paymentAddress),
                );
                lastAttemptCartIdRef.current = nextCartId;
                const sameCartCandidate = preview?.data?.cartId === nextCartId
                    ? preview.data
                    : (activeCart?.cartId === nextCartId ? activeCart : null);
                const sameCartExpired = Boolean(
                    sameCartCandidate &&
                    ['Preparing', 'Ready'].includes(sameCartCandidate.status) &&
                    sameCartCandidate.expiresAtUtc &&
                    new Date(sameCartCandidate.expiresAtUtc).getTime() <= Date.now(),
                );
                const needsSameCartExpectedVersion = Boolean(
                    sameCartCandidate &&
                    (sameCartCandidate.status === 'AwaitingTopUp' ||
                        sameCartCandidate.status === 'Failed' ||
                        sameCartCandidate.status === 'Expired' ||
                        sameCartExpired),
                );
                const expectedReservationId = needsSameCartExpectedVersion
                    ? (normalizeNonEmptyUuid(sameCartCandidate?.reservationId) || getStoredCourseCartReservationId(nextCartId))
                    : null;
                let cartReplaceTarget = null;
                const activeCartTarget = activeBatch || (activeCart && activeCart.cartId !== nextCartId ? activeCart : null);
                if (activeCartTarget) {
                    if (!isTargetReplaceable(activeCartTarget)) {
                        if (activeBatch?.batchId) {
                            setProcessingPhase('redirecting');
                            router.push(`/checkout/result?source=noor&batchId=${encodeURIComponent(activeBatch.batchId)}`);
                            return;
                        }
                        throw new Error('پرداخت قبلی شما در حال بررسی یا نهایی‌سازی است. لطفاً وضعیت آن را در صفحه نتیجه پیگیری کنید.');
                    }
                    cartReplaceTarget = buildReplaceTarget(activeCartTarget);
                    if (!cartReplaceTarget) {
                        throw new Error('نسخه خرید فعال در دسترس نیست. لطفاً وضعیت سبد را دوباره بررسی کنید.');
                    }
                }
                const data = await prepareCourseCart({
                    cartId: nextCartId,
                    items: parsedItems,
                    externalCourseIds,
                    couponCode,
                    ...(expectedReservationId ? { expectedReservationId } : {}),
                    replaceTarget: cartReplaceTarget,
                }, session.user.jwt);
                if (cartReplaceTarget && currentPreviewKey.current === paymentKey) {
                    setActiveBatch(null);
                    setActiveCart(data);
                }
                if (currentPreviewKey.current !== paymentKey) return;
                if (data.status === 'Paid') {
                    setProcessingPhase('redirecting');
                    router.push('/checkout/result?source=noor&cartId=' + encodeURIComponent(data.cartId));
                    return;
                }
                if (hasPhysicalProducts && data.addressVersion !== profileAddressVersion(true, paymentAddress)) {
                    reloadAddress();
                    return;
                }
                const isDataPayable = data.status === 'Ready' || data.status === 'AwaitingTopUp' || isUnderReviewCart(data);
                if (!isDataPayable) throw new Error('سبد برای پرداخت آماده نیست. دوباره تلاش کنید.');
                walletRequest.current += 1;
                setWalletPreview({
                    jwt: session.user.jwt,
                    status: typeof data.balanceInNoor === 'number' ? 'ready' : 'unavailable',
                    balance: typeof data.balanceInNoor === 'number' ? data.balanceInNoor : null,
                });
                setCheckoutPreview({ key: paymentKey, data });
                if (couponCode) useCartStore.getState().applyCoupon({ code: couponCode,
                    discountAmount: data.couponDiscountInNoor, awaitingQuote: false });
                if (!preview.data || !sameCourseCartPrice(preview.data, data)) {
                    setErrorMessage(preview.data
                        ? 'قیمت، تخفیف یا هزینه ارسال تغییر کرده است. مبلغ به‌روز را بررسی کنید و برای تأیید دوباره دکمه پرداخت را بزنید.'
                        : 'مبلغ معتبر سبد دریافت شد. آن را بررسی کنید و برای تأیید دکمه پرداخت را بزنید.');
                    return;
                }
                const payOnline = data.shortfallInNoor > 0 || data.status === 'AwaitingTopUp' || isUnderReviewCart(data);
                if (Number(data.priceInNoor) === 0) {
                    setProcessingPhase('free');
                } else if (payOnline) {
                    setProcessingPhase('gateway');
                } else {
                    setProcessingPhase('wallet');
                }
                await executeNoorCartPurchase({
                    cartId: data.cartId,
                    confirmedQuote: data.reservationId ? {
                        expectedReservationId: data.reservationId,
                        expectedTotalInNoor: data.priceInNoor,
                    } : null,
                    jwt: session?.user?.jwt,
                    router,
                    payOnline,
                    items,
                    session,
                    orders,
                    onPaymentStageChange: (stage) => {
                        if (currentPreviewKey.current === paymentKey) {
                            setProcessingPhase(stage);
                        }
                    },
                });
            } else {
                // هیچ مسیر سفارش‌سازی استرپی برای خرید جدید وجود ندارد؛ اقلام ناشناخته باید از سبد حذف شوند.
                throw new Error('سبد شامل قلمی است که قابل پرداخت نیست. لطفاً آن را حذف کنید.');
            }
        } catch (err) {
            if (currentPreviewKey.current !== paymentKey) return;
            console.error('Payment Error:', err);
            if (['RESERVATION_EXPIRED', 'QUOTE_CHANGED', 'ADDRESS_CHANGED', 'STOCK_UNAVAILABLE', 'ITEM_UNAVAILABLE', 'COUPON_INVALID', 'ROUTE_CHANGED', 'PAYMENT_ATTEMPT_NOT_READY'].includes(err?.code)) {
                setPendingReadyBatch(null);
            }
            if (err?.code === 'ACTIVE_CHECKOUT' || err?.code === 'BATCH_CONFLICT' || err?.code === 'CART_CONFLICT' || err?.code === 'PAYMENT_ATTEMPT_NOT_READY') {
                const refreshSeq = ++conflictRefreshSeqRef.current;
                const isStaleRefresh = () => currentPreviewKey.current !== paymentKey || conflictRefreshSeqRef.current !== refreshSeq;
                getActiveCheckoutBatch().then((b) => {
                    if (isStaleRefresh()) return;
                    setActiveBatch(b?.batchId && ACTIVE_BATCH_STATUSES.has(b.status) ? b : null);
                }).catch(() => {});
                if (typeof getActiveCourseCart === 'function' && session?.user?.jwt) {
                    getActiveCourseCart(session.user.jwt, undefined, session.user.id).then((c) => {
                        if (isStaleRefresh()) return;
                        setActiveCart(c && ['Preparing', 'Ready', 'AwaitingTopUp'].includes(c.status) ? c : null);
                    }).catch(() => {});
                }
                const conflictCartId = lastAttemptCartIdRef.current;
                if (err?.code === 'CART_CONFLICT' && conflictCartId && typeof getCourseCart === 'function' && session?.user?.jwt) {
                    getCourseCart(conflictCartId, session.user.jwt).then((freshCart) => {
                        if (isStaleRefresh() || !freshCart) return;
                        if (!['Preparing', 'Ready', 'AwaitingTopUp'].includes(freshCart.status)) return;
                        setActiveCart(freshCart);
                        setCheckoutPreview({
                            key: paymentKey,
                            data: freshCart && typeof freshCart === 'object'
                                ? { ...freshCart, shippingRuleLabel: buyerFacingText(freshCart.shippingRuleLabel) }
                                : freshCart,
                        });
                    }).catch(() => {});
                }
            }
            if (err?.code === 'CART_STALE_QUOTE') {
                setPreviewRevision(rev => rev + 1);
            }
            if (err?.reason === 'MULTIPLE_ORIGINS') {
                setServerBatchRoute(true);
                setPreviewRevision(rev => rev + 1);
                setErrorMessage('مبدأهای ارسال سبد تغییر کرده‌اند. مبلغ جدید را بررسی و دوباره تأیید کنید.');
                return;
            }
            if (err?.code === 'ROUTE_CHANGED') {
                setServerRoute(null);
                setPreviewRevision(rev => rev + 1);
            }
            const isTransientUnavailable = (err?.status === 503 && err?.code !== 'PAYMENT_ATTEMPT_NOT_READY') || err?.code === 'CART_UNAVAILABLE' || err?.code === 'BATCH_UNAVAILABLE';
            setErrorMessage(
                isTransientUnavailable
                    ? (getBatchReasonMessage(err?.code) || 'ارتباط با سامانه مالی موقتاً برقرار نشد. لطفاً لحظاتی بعد دوباره تلاش کنید.')
                    : (cartStockErrorMessage(err, items) ||
                        (err?.code && (Array.isArray(err.lines) && err.lines.length > 0 || err.code !== 'CART_STOCK_UNAVAILABLE')
                            ? formatBatchErrorWithLines(err, items)
                            : null) ||
                        buyerFacingText(err.message, err.reason) ||
                        'خطا در فرآیند پرداخت. لطفاً مجدداً تلاش کنید.')
            );
        } finally {
            paymentLock.current = false;
            setIsProcessing(false);
            setProcessingPhase(null);
        }
    };

    /**
     * بررسی مجدد اتصال و وضعیت فیلترشکن
     */
    const handleRecheckVpn = async () => {
        if (isCheckingVpn) return;
        setIsCheckingVpn(true);
        try {
            const result = await checkPaymentConnection({ refresh: true });
            if (result?.isVpn === false) {
                setErrorMessage(null);
            } else if (result?.isVpn === true) {
                setErrorMessage('فیلترشکن شما روشن است');
            } else {
                setErrorMessage(null);
            }
        } catch {
            setErrorMessage(null);
        } finally {
            setIsCheckingVpn(false);
        }
    };

    /**
     * پس از ذخیره، پروفایل و مبلغ را بازخوانی می‌کنیم؛ پرداخت نیازمند اقدام دوباره است.
     */
    const handleAddressSuccess = (savedAddr) => {
        if (addressOwnerRef.current !== addressOwnerKey) return;
        setIsAddressModalOpen(false);
        savedAddressRef.current = { ownerKey: addressOwnerKey, identity: addressIdentity(savedAddr) };
        reloadAddress();
    };

    /**
     * هندلر افزایش تعداد محصول
     */
    const handleIncrement = (itemId, currentQuantity, type) => {
        updateQuantity(itemId, currentQuantity + 1, type);
    };

    /**
     * هندلر کاهش تعداد محصول
     * اگر تعداد به 0 برسد، آیتم حذف می‌شود
     */
    const handleDecrement = (itemId, currentQuantity, type) => {
        if (currentQuantity > 1) {
            updateQuantity(itemId, currentQuantity - 1, type);
        } else {
            removeItem(itemId, type);
        }
    };

    /**
     * هندلر حذف آیتم از سبد
     */
    const handleRemove = (itemId, type) => {
        removeItem(itemId, type);
    };

    /**
     * ساخت URL صحیح برای محصولات بر اساس اطلاعات دسته‌بندی
     * اگر اطلاعات category موجود باشد، URL کامل با دسته‌بندی می‌سازد
     * در غیر این صورت، از مسیر قدیمی استفاده می‌کند (که redirect می‌شود)
     * 
     * @param {Object} item - آیتم محصول از سبد خرید
     * @returns {string} - مسیر URL برای محصول
     */
    const constructProductUrl = (item) => {
        // اگر اطلاعات دسته‌بندی موجود نیست، از مسیر قدیمی استفاده می‌کنیم
        if (!item.categorySlug) {
            return `/product/${item.slug}`;
        }

        // اگر زیردسته هم موجود باشد
        if (item.subcategorySlug) {
            return `/products/${item.categorySlug}/${item.subcategorySlug}/${item.slug}`;
        }

        // فقط دسته اصلی موجود است
        return `/products/${item.categorySlug}/${item.slug}`;
    };

    // تا زمان hydration، loading نمایش می‌دهیم
    if (!isHydrated) {
        return (
            <div className={styles.cartPage}>
                <div className={styles.container}>
                    <div style={{ marginBottom: '24px' }}>
                        <div style={{ width: '150px', height: '24px', backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: '4px' }}></div>
                    </div>
                    <div className={styles.cartGrid}>
                        <div className={styles.itemsColumn}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                                <CardSkeletonHorizontal />
                                <CardSkeletonHorizontal />
                                <CardSkeletonHorizontal />
                            </div>
                        </div>
                        <aside className={styles.sidebar}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', padding: '24px' }}>
                                <div style={{ width: '100%', height: '24px', backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: '4px' }}></div>
                                <div style={{ width: '100%', height: '1px', backgroundColor: 'rgba(255,255,255,0.1)' }}></div>
                                <div style={{ width: '70%', height: '24px', backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: '4px' }}></div>
                                <div style={{ width: '100%', height: '48px', backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: '8px', marginTop: '16px' }}></div>
                            </div>
                        </aside>
                    </div>
                </div>
            </div>
        );
    }

    /**
     * تفکیک آیتم‌ها به محصولات و دوره‌ها
     * این کار باعث می‌شود که بتوانیم هر دسته را جداگانه نمایش دهیم
     */
    /**
     * تفکیک آیتم‌ها به محصولات و دوره‌ها/فصل‌ها
     * این کار باعث می‌شود که بتوانیم هر دسته را جداگانه نمایش دهیم
     */
    const products = items.filter((item) => item.type === 'product');
    const coursesAndChapters = items.filter(
        (item) => item.type === 'course' || item.type === 'chapter'
    );

    const renderProductRow = (item) => {
        const quotedRows = isMultiGroup
            ? preview?.data?.groups?.filter(g => !g.isDigital).flatMap(g => g.quotedItems || [])
            : preview?.data?.items;
        const id = String(getCartItemExternalId(item) || '').trim();
        const canonicalId = value => normalizeNonEmptyUuid(value)?.toLowerCase() || value;
        const quoted = quotedRows?.find(row => canonicalId(String(cartRowExternalId(row) || '').trim()) === canonicalId(id));
        const useServerPrice = status === 'authenticated' && isCartEligible;
        const price = useServerPrice ? (quoted?.basePriceInNoor ?? quoted?.priceInNoor) : item.price;
        const lineTotal = useServerPrice
            ? (quoted?.lineTotalInNoor ?? (price != null && quoted?.quantity != null ? price * quoted.quantity : null))
            : (Number(item.price) || 0) * (Number(item.quantity) || 1);
        const showPrice = value => value != null
            ? <PriceWithHint price={value} size="sm" hideHint={true} />
            : (isPreviewLoading ? 'در انتظار بررسی قیمت' : 'نامشخص');
        return (
        <div key={cartItemKey(item)} className={styles.cartItem}>
            <Link href={constructProductUrl(item)} className={styles.itemImage}>
                <Image
                    src={item.image || '/images/forempties2.png'}
                    alt={item.title || 'تصویر محصول'}
                    fill
                    sizes="(max-width: 768px) 100px, 120px"
                    className={styles.image}
                />
            </Link>

            <Link href={constructProductUrl(item)} className={styles.itemInfo}>
                <h3 className={styles.itemTitle}>{item.title}</h3>
                <div className={styles.itemPrice}>
                    {showPrice(price)}
                </div>
            </Link>

            <div className={styles.quantityController}>
                <button
                    onClick={() => handleDecrement(item.id, item.quantity, item.type)}
                    className={styles.quantityButton}
                    aria-label="کاهش تعداد"
                >
                    -
                </button>
                <span className={styles.quantityDisplay}>{item.quantity}</span>
                <button
                    onClick={() => handleIncrement(item.id, item.quantity, item.type)}
                    className={styles.quantityButton}
                    disabled={typeof item.stock === 'number' && item.quantity >= item.stock}
                    style={typeof item.stock === 'number' && item.quantity >= item.stock ? { opacity: 0.5, cursor: 'not-allowed' } : {}}
                    aria-label="افزایش تعداد"
                >
                    +
                </button>
            </div>

            <div className={styles.itemTotal}>
                {showPrice(lineTotal)}
            </div>

            <button
                onClick={() => handleRemove(item.id, item.type)}
                className={styles.removeButton}
                aria-label="حذف از سبد"
            >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polyline points="3 6 5 6 21 6"></polyline>
                    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                </svg>
            </button>
        </div>
        );
    };

    const renderDigitalRow = (item) => {
        const itemExternalId = item.type === 'chapter'
            ? (item.integrationId || item.externalCourseId)
            : (item.documentId || item.externalCourseId);
        const quote = isCartEligible
            ? (isMultiGroup
                ? preview?.data?.groups?.find((g) => g.isDigital)?.quotedItems?.find((q) => cartRowExternalId(q) === itemExternalId)
                : (preview?.data?.items || preview?.data?.courses)?.find((course) => cartRowExternalId(course) === itemExternalId))
            : null;
        const price = !isCartEligible || status !== 'authenticated'
            ? item.price
            : quote
                ? (quote.basePriceInNoor != null ? quote.basePriceInNoor : quote.priceInNoor)
                : isPreviewLoading
                    ? undefined
                    : null;
        const coursePageSlug = item.slug ? item.slug.split('-chapter-')[0] : '';
        const itemHref = item.type === 'chapter' ? `/courses/${coursePageSlug}` : `/courses/${item.slug}`;
        const isLegacyChapter = item.type === 'chapter' && !item.integrationId && !item.externalCourseId;
        const isOwned = status === 'authenticated' && isCartItemPurchasedByUser(item, { session, orders });
        const itemTitle = getCartItemDisplayTitle(item, quote);

        return (
            <div key={cartItemKey(item)} className={`${styles.cartItem} ${isOwned ? styles.ownedItemRow : ''}`}>
                <Link href={itemHref} className={styles.itemImage}>
                    <Image
                        src={item.image || '/images/forempties2.png'}
                        alt={itemTitle}
                        fill
                        sizes="(max-width: 768px) 100px, 120px"
                        className={styles.image}
                    />
                </Link>

                <Link href={itemHref} className={styles.itemInfo}>
                    <h3 className={styles.itemTitle}>{itemTitle}</h3>
                    <div className={styles.itemPrice}>
                        {price === undefined
                            ? 'در انتظار بررسی قیمت'
                            : price === null
                                ? 'نامشخص'
                                : <PriceWithHint price={price} size="sm" hideHint={true} />}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <span className={styles.courseLabel}>
                            {item.type === 'chapter' ? 'فصل آموزشی' : (item.isChaptered ? 'دوره آموزشی (پکیج کامل)' : 'دوره آموزشی')}
                        </span>
                        {isOwned && <span className={styles.ownedBadge}>خریداری‌شده</span>}
                    </div>
                    {item.deductedAmount > 0 && (
                        <span style={{ fontSize: '0.8rem', color: '#38bdf8', marginTop: '3px', display: 'block' }}>
                            (کسر هزینه <PriceWithHint price={item.deductedAmount} size="sm" hideHint={true} /> بابت فصل‌های قبلی)
                        </span>
                    )}
                    {isOwned && (
                        <div className={styles.itemOwnedWarning} role="alert">
                            این {item.type === 'chapter' ? 'فصل' : 'دوره'} قبلاً خریداری شده است. برای ادامه تسویه، لطفاً این قلم را از سبد حذف کنید.
                        </div>
                    )}
                    {isLegacyChapter && (
                        <div style={{
                            marginTop: '6px',
                            padding: '4px 8px',
                            backgroundColor: 'rgba(239, 68, 68, 0.12)',
                            border: '1px solid rgba(239, 68, 68, 0.4)',
                            borderRadius: '6px',
                            color: '#fca5a5',
                            fontSize: '0.75rem',
                            lineHeight: '1.4',
                        }}>
                            شناسهٔ این فصل به‌روزرسانی شده است؛ لطفاً این قلم را حذف کرده و مجدداً از صفحهٔ دوره انتخاب کنید.
                        </div>
                    )}
                </Link>

                <div className={styles.spacer}></div>

                <div className={styles.itemTotal}>
                    {price === undefined
                        ? 'در انتظار بررسی قیمت'
                        : price === null
                            ? 'نامشخص'
                            : <PriceWithHint price={price} size="sm" hideHint={true} />}
                </div>

                <button
                    onClick={() => handleRemove(item.id, item.type)}
                    className={styles.removeButton}
                    aria-label="حذف از سبد"
                >
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <polyline points="3 6 5 6 21 6"></polyline>
                        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                    </svg>
                </button>
            </div>
        );
    };

    const breadcrumbItems = [
        { label: 'خانه', href: '/' },
        { label: 'سبد خرید' }
    ];

    /**
     * Empty State - زمانی که سبد خرید خالی است
     */
    if (itemsCount === 0) {
        return (
            <div className={styles.cartPage}>
                <div className={styles.container}>
                    <Breadcrumb items={breadcrumbItems} />
                    {removalError && <p role="alert">{removalError}</p>}
                    <EmptyCartState
                        title="سبد خرید شما خالی است"
                        description="هنوز محصول یا دوره‌ای به سبد خرید خود اضافه نکرده‌اید."
                        buttonText="بازگشت به دوره"
                        buttonHref="/courses"
                    />
                </div>
            </div>
        );
    }

    /**
     * Main Cart View - زمانی که آیتمی در سبد وجود دارد
     * شامل لیست محصولات/دوره‌ها و Sidebar خلاصه سفارش
     */
    return (
        <div className={styles.cartPage}>
            <div className={styles.container}>
                {removalError && <p role="alert">{removalError}</p>}
                <Breadcrumb items={breadcrumbItems} />

                <div className={styles.cartGrid}>
                {/* ستون اصلی: لیست آیتم‌ها */}
                <div className={styles.itemsColumn}>

                    {activeBatch?.batchId && ACTIVE_BATCH_STATUSES.has(activeBatch.status) && (
                        <div className={styles.activeBatchBanner} role="region" aria-label="خرید فعال">
                            <div className={styles.activeBatchInfo}>
                                <strong>
                                    {activeBatch.status === 'AwaitingTopUp'
                                        ? 'پرداخت قبلی شما هنوز تأیید نشده است'
                                        : activeBatch.status === 'Finalizing'
                                            ? 'سفارش‌های خرید قبلی در حال ثبت نهایی هستند'
                                            : activeBatch.status === 'Ready'
                                                ? 'یک پیشنهاد قیمت رزروشده در انتظار تأیید شماست'
                                                : 'درخواست خرید قبلی شما در حال آماده‌سازی است'}
                                </strong>
                                <span>
                                    {activeBatch.status === 'Finalizing'
                                        ? 'برای جلوگیری از خرید تکراری، وضعیت پرداخت قبلی را مشاهده کنید.'
                                        : (activeBatch.status === 'Ready' && pendingReadyBatch?.batch?.batchId === activeBatch.batchId)
                                            ? 'مبلغ جدید را بررسی کنید و با «تأیید مبلغ جدید و ادامه پرداخت» خرید را ادامه دهید.'
                                            : 'می‌توانید وضعیت آن را ببینید یا با «بررسی و ادامه پرداخت» خرید جدید را آغاز کنید.'}
                                </span>
                            </div>
                            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                                <Link
                                    href={`/checkout/result?source=noor&batchId=${encodeURIComponent(activeBatch.batchId)}`}
                                    className={styles.activeBatchLink}
                                >
                                    مشاهده وضعیت
                                </Link>
                                {(activeBatch.status === 'Preparing' || activeBatch.status === 'Ready') && (
                                    <button
                                        type="button"
                                        onClick={handleCancelActiveBatch}
                                        disabled={isCancellingBatch}
                                        className={styles.activeBatchLink}
                                        style={{ cursor: 'pointer', background: 'transparent' }}
                                    >
                                        {isCancellingBatch ? 'در حال انصراف...' : 'انصراف'}
                                    </button>
                                )}
                            </div>
                        </div>
                    )}

                    {isMultiGroup ? (
                        (Array.isArray(preview?.data?.groups) && preview.data.groups.length > 0
                            ? preview.data.groups.map((g) => {
                                const groupItems = (g.quotedItems || [])
                                    .map((q) => {
                                        const qId = String(cartRowExternalId(q) || '').toLowerCase();
                                        return items.find((it) => String(getCartItemExternalId(it) || '').toLowerCase() === qId
                                            && (g.isDigital ? it.type !== 'product' : it.type === 'product'));
                                    })
                                    .filter(Boolean);
                                return {
                                    groupKey: g.groupKey,
                                    isDigital: g.isDigital,
                                    originId: g.shippingOriginId || null,
                                    originLabel: g.originLabel,
                                    items: groupItems,
                                };
                            }).filter((g) => g.items.length > 0)
                            : cartGroups
                        ).map((group) => {
                            const groupQuote = preview?.data?.groups?.find((g) => g.groupKey === group.groupKey) || null;
                            return (
                                <div
                                    key={group.groupKey}
                                    className={styles.section}
                                    data-testid={`shipment-group-${group.isDigital ? 'digital' : group.originId}`}
                                >
                                    <div className={styles.shipmentHeader}>
                                        <div className={styles.shipmentTitleWrap}>
                                            <h2 className={`${styles.sectionTitle} ${styles.shipmentTitle}`}>
                                                <span>
                                                    {group.isDigital
                                                        ? group.originLabel
                                                        : `سفارش‌های ارسالی از ${group.originLabel}`}
                                                </span>
                                                <span className={styles.shipmentCountBadge}>
                                                    {formatPrice(group.items.length)}
                                                </span>
                                            </h2>
                                        </div>
                                        <span className={styles.shipmentShippingBadge}>
                                            {group.isDigital
                                                ? 'بدون هزینه ارسال'
                                                : status !== 'authenticated'
                                                    ? 'ارسال پس از ورود محاسبه می‌شود'
                                                    : isPreviewLoading
                                                        ? 'در حال محاسبه ارسال...'
                                                        : !groupQuote
                                                            ? (hasAddressPreviewError ? 'پس از ثبت آدرس' : 'نامشخص')
                                                            : groupQuote.shippingAmountInNoor === 0
                                                                ? 'ارسال رایگان'
                                                                : `هزینه ارسال: ${formatPrice(groupQuote.shippingAmountInNoor)} نور`}
                                        </span>
                                    </div>
                                    <div className={styles.itemsList}>
                                        {group.isDigital
                                            ? group.items.map(renderDigitalRow)
                                            : group.items.map(renderProductRow)}
                                    </div>
                                </div>
                            );
                        })
                    ) : (
                        <>
                            {products.length > 0 && (
                                <div className={styles.section}>
                                    <h2 className={styles.sectionTitle}>محصولات ({products.length})</h2>
                                    <div className={styles.itemsList}>
                                        {products.map(renderProductRow)}
                                    </div>
                                </div>
                            )}

                            {coursesAndChapters.length > 0 && (
                                <div className={styles.section}>
                                    <h2 className={styles.sectionTitle}>
                                        دوره‌ها و فصل‌های آموزشی ({coursesAndChapters.length})
                                    </h2>
                                    <div className={styles.itemsList}>
                                        {coursesAndChapters.map(renderDigitalRow)}
                                    </div>
                                </div>
                            )}
                        </>
                    )}
                </div>

                {/* Sidebar: تسویه سفارش */}
                <aside className={styles.sidebar}>
                    <div className={styles.summary}>
                        <div className={styles.summaryHeader}>
                            <h2 className={styles.summaryTitle}>تسویه سفارش</h2>
                            <span className={styles.summaryCount}>
                                {formatPrice(itemsCount)} {products.length > 0 && coursesAndChapters.length === 0 ? 'کالا' : coursesAndChapters.length > 0 && products.length === 0 ? 'دوره' : 'مورد'}
                            </span>
                        </div>

                        {/* باکس مجزای موجودی کیف نور در بالای سایدبار */}
                        {status === 'authenticated' && isCartEligible && (
                            <div
                                className={`${styles.walletBox} ${hasSufficientNoor ? styles.walletBoxSufficient : ''} ${willPayOnline ? styles.walletBoxShortfall : ''}`}
                                data-testid="wallet-summary-box"
                            >
                                <div className={styles.walletBoxHeader}>
                                    <span className={styles.walletBoxLabel}>
                                        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                            <path d="M21 12V7H5a2 2 0 0 1 0-4h14v4" />
                                            <path d="M3 5v14a2 2 0 0 0 2 2h16v-5" />
                                            <path d="M18 12a2 2 0 0 0 0 4h4v-4Z" />
                                        </svg>
                                        <span>موجودی کیف نور:</span>
                                    </span>
                                    <strong className={styles.walletBoxValue}>
                                        {isWalletLoading
                                            ? 'در حال بررسی...'
                                            : balance == null
                                                ? 'در دسترس نیست؛ هنگام پرداخت بررسی می‌شود'
                                                : `${formatPrice(balance)} نور`}
                                    </strong>
                                </div>

                                {hasSufficientNoor && (
                                    <p className={styles.walletSufficientNote}>
                                        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                            <polyline points="20 6 9 17 4 12" />
                                        </svg>
                                        <span>موجودی کیف نور برای این خرید کافی است</span>
                                    </p>
                                )}

                                {preview?.data && (needsOnlinePayment || isAwaitingTopUp || isCartUnderReview) && shortfall > 0 && (
                                    <div className={styles.walletShortfallRow}>
                                        <span>کسری قابل پرداخت آنلاین:</span>
                                        <strong>{formatPrice(shortfall)} نور</strong>
                                    </div>
                                )}

                                {preview?.data && (isAwaitingTopUp || isCartUnderReview) && (
                                    <div className={styles.awaitingTopUpNotice}>
                                        <span>
                                            {isCartUnderReview
                                                ? reviewNoticeText
                                                : 'پرداخت قبلی شما هنوز تأیید نشده است. اگر از درگاه بازگشته‌اید، ممکن است وضعیت آن در حال بررسی باشد.'}
                                        </span>
                                        <div className={styles.awaitingTopUpLinkWrap}>
                                            <Link
                                                href={preview.data.batchId && !preview.data.cartId
                                                    ? `/checkout/result?batchId=${encodeURIComponent(preview.data.batchId)}`
                                                    : `/checkout/result?source=noor&cartId=${encodeURIComponent(preview.data.cartId)}`}
                                                className={styles.awaitingTopUpLink}
                                            >
                                                پیگیری و استعلام وضعیت پرداخت قبلی
                                            </Link>
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}

                        {status === 'unauthenticated' && (
                            <p className={styles.guestNotice}>
                                برای محاسبه قیمت نهایی، هزینه ارسال و بررسی موجودی کیف نور وارد حساب کاربری شوید.
                            </p>
                        )}

                        {/* آدرس تحویل و مبدأ ارسال سفارش فیزیکی */}
                        {hasPhysicalProducts && !addressReadPending && !addressReadError && (deliveryAddress?.fullAddress || shippingOriginName || (status === 'authenticated' && hasAddressPreviewError)) && (
                            <div className={styles.shippingSection}>
                                {deliveryAddress?.fullAddress ? (
                                    <div className={styles.addressSummaryCard}>
                                        <div className={styles.addressSummaryHeader}>
                                            <span className={styles.addressSummaryTitle}>
                                                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                                    <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                                                    <circle cx="12" cy="10" r="3" />
                                                </svg>
                                                <span>آدرس تحویل</span>
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => openAddressModal('edit')}
                                                className={styles.changeAddressBtn}
                                            >
                                                {hasAddressPreviewError ? 'ویرایش آدرس' : 'تغییر آدرس'}
                                            </button>
                                        </div>
                                        <p className={styles.addressSummaryText}>
                                            {formatDeliveryAddressLine(deliveryAddress)}
                                        </p>
                                        {deliveryAddress.recipientName?.trim() && (
                                            <span className={styles.addressRecipient}>
                                                تحویل‌گیرنده: {deliveryAddress.recipientName.trim()}
                                            </span>
                                        )}
                                    </div>
                                ) : (
                                    <div className={styles.addressSummaryCard}>
                                        <div className={styles.addressSummaryHeader}>
                                            <span className={styles.addressSummaryTitle}>
                                                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                                    <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                                                    <circle cx="12" cy="10" r="3" />
                                                </svg>
                                                <span>آدرس تحویل</span>
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => openAddressModal('edit')}
                                                className={styles.changeAddressBtn}
                                            >
                                                ثبت آدرس
                                            </button>
                                        </div>
                                        <p className={styles.addressSummaryText}>
                                            هنوز آدرسی برای ارسال سفارش ثبت نشده است.
                                        </p>
                                    </div>
                                )}
                                {shippingOriginName && !isMultiGroup && (
                                    <div className={styles.shippingOriginBox} data-testid="shipping-origin">
                                        مبدأ ارسال: {shippingOriginName}
                                    </div>
                                )}
                            </div>
                        )}

                        {/* بخش اقلام، تخفیف، ارسال و کد تخفیف */}
                        <div className={styles.summaryGroup}>
                            {/* قیمت کالاها */}
                            <div className={styles.summaryRow}>
                                <span>قیمت کالاها:</span>
                                {status !== 'authenticated' ? (
                                    <PriceWithHint price={totalPrice} size="sm" hideHint={true} />
                                ) : isPreviewLoading ? (
                                    <span className={styles.summaryMutedValue}>در انتظار بررسی قیمت</span>
                                ) : isCartEligible && !preview?.data ? (
                                    <span className={styles.summaryMutedValue}>{hasAddressPreviewError ? 'پس از ثبت آدرس' : 'نامشخص'}</span>
                                ) : (
                                    <PriceWithHint price={preview?.data?.originalTotalInNoor ?? totalPrice} size="sm" hideHint={true} />
                                )}
                            </div>

                            {/* سود تخفیف خود محصولات در صورت وجود */}
                            {(preview?.data?.itemDiscountInNoor ?? (isCartEligible ? 0 : itemLevelDiscount)) > 0 && (
                                <div className={`${styles.summaryRow} ${styles.summaryRowDiscount}`}>
                                    <span>سود شما از خرید:</span>
                                    <PriceWithHint price={preview?.data?.itemDiscountInNoor ?? itemLevelDiscount} size="sm" hideHint={true} />
                                </div>
                            )}

                            {deductedAmount > 0 && (
                                <div className={`${styles.summaryRow} ${styles.summaryRowDeducted}`}>
                                    <span>کسر پرداختی فصل‌های قبلی:</span>
                                    <strong>
                                        - <PriceWithHint price={deductedAmount} size="sm" hideHint={true} />
                                    </strong>
                                </div>
                            )}

                            {/* نمایش ردیف تخفیف کوپن در صورت اعمال */}
                            {(preview?.data?.couponDiscountInNoor ?? (isCartEligible ? 0 : couponDiscount)) > 0 && (
                                <div className={`${styles.summaryRow} ${styles.summaryRowDiscount}`}>
                                    <span>تخفیف کوپن ({appliedCoupon?.code}):</span>
                                    <span className={styles.ltrInline}>
                                        - <PriceWithHint price={preview?.data?.couponDiscountInNoor ?? couponDiscount} size="sm" hideHint={true} />
                                    </span>
                                </div>
                            )}

                            {/* ردیف هزینه ارسال در صورت وجود کالای فیزیکی در سبد */}
                            {hasPhysicalProducts && (
                                <>
                                    <div className={styles.summaryRow}>
                                        <span>
                                            {buyerFacingText(preview?.data?.shippingRuleLabel) === 'برآورد هزینه ارسال'
                                                ? 'برآورد هزینهٔ ارسال و بسته‌بندی:'
                                                : isMultiGroup
                                                    ? 'جمع هزینهٔ ارسال مرسوله‌ها:'
                                                    : 'هزینهٔ ارسال و بسته‌بندی:'}
                                        </span>
                                        {status !== 'authenticated' ? (
                                            <span className={styles.summaryMutedValue}>پس از ورود محاسبه می‌شود</span>
                                        ) : isPreviewLoading ? (
                                            <span className={styles.summaryMutedValue}>در انتظار بررسی</span>
                                        ) : isCartEligible && !preview?.data ? (
                                            <span className={styles.summaryMutedValue}>{hasAddressPreviewError ? 'پس از ثبت آدرس' : 'نامشخص'}</span>
                                        ) : (preview?.data?.shippingAmountInNoor === 0 ? (
                                            <span className={styles.freeShippingBadge}>رایگان</span>
                                        ) : (
                                            <PriceWithHint price={preview?.data?.shippingAmountInNoor ?? 0} size="sm" hideHint={true} />
                                        ))}
                                    </div>
                                    {isMultiGroup && Array.isArray(preview?.data?.groups) && preview.data.groups
                                        .filter((g) => !g.isDigital)
                                        .map((g) => (
                                            <div key={g.groupKey} className={`${styles.summaryRow} ${styles.summarySubRow}`}>
                                                <span>ارسال از {g.originLabel}:</span>
                                                {g.shippingAmountInNoor === 0
                                                    ? <span className={styles.freeShippingBadge}>رایگان</span>
                                                    : <PriceWithHint price={g.shippingAmountInNoor} size="sm" hideHint={true} />}
                                            </div>
                                        ))}
                                </>
                            )}

                            {/* بخش کد تخفیف */}
                            <div className={styles.couponSection}>
                                <DiscountCouponInput />
                            </div>
                        </div>

                        <div className={styles.divider}></div>

                        {/* بخش جمع نهایی و اقدام پرداخت */}
                        <div className={styles.summaryGroup}>
                            {/* مجموع نهایی قابل پرداخت */}
                            <div className={styles.summaryTotal}>
                                <span>مبلغ قابل پرداخت:</span>
                                {status !== 'authenticated' ? (
                                    <PriceWithHint price={finalTotalPrice} size="md" />
                                ) : isPreviewLoading ? (
                                    <span className={styles.summaryMutedValue}>در انتظار بررسی قیمت</span>
                                ) : isCartEligible && !preview?.data ? (
                                    <span className={styles.summaryMutedValue}>{hasAddressPreviewError ? 'پس از ثبت آدرس' : 'نامشخص'}</span>
                                ) : (
                                    <PriceWithHint price={preview?.data?.priceInNoor ?? finalTotalPrice} size="md" />
                                )}
                            </div>
                            {hasOwnedCartItems && (
                                <div className={styles.ownedItemsNotice} role="alert">
                                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                        <circle cx="12" cy="12" r="10"></circle>
                                        <line x1="12" y1="8" x2="12"></line>
                                        <line x1="12" y1="16" x2="12.01" y2="16"></line>
                                    </svg>
                                    <span>
                                        یک یا چند دوره در سبد خرید قبلاً توسط شما خریداری شده است. لطفاً آن‌ها را از سبد حذف کنید.
                                    </span>
                                </div>
                            )}

                            {(hasAddressPreviewError || hasAddressPaymentError) && (
                                <div className={styles.addressPromptBox} role="alert" data-testid="address-prompt-box">
                                    <div className={styles.addressPromptHeader}>
                                        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                            <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path>
                                            <circle cx="12" cy="10" r="3"></circle>
                                        </svg>
                                        <span>{addressNoticeTitle}</span>
                                    </div>
                                    <p className={styles.addressPromptText}>{addressNoticeText}</p>
                                    <div className={styles.addressPromptActions}>
                                        <button
                                            type="button"
                                            onClick={() => openAddressModal('edit')}
                                            className={styles.addressPromptBtn}
                                        >
                                            {addressActionLabel}
                                        </button>
                                    </div>
                                </div>
                            )}

                            {isCartEligible && preview?.error && !hasAddressPreviewError && (
                                <div className={styles.previewError} role="alert">
                                    <div className={styles.previewErrorBody}>
                                        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                            <circle cx="12" cy="12" r="10"></circle>
                                            <line x1="12" y1="8" x2="12"></line>
                                            <line x1="12" y1="16" x2="12.01" y2="16"></line>
                                        </svg>
                                        <p>{preview.error}</p>
                                    </div>
                                    <div className={styles.previewErrorActions}>
                                        <button type="button" onClick={() => setPreviewRevision(value => value + 1)}>بررسی دوباره</button>
                                    </div>
                                </div>
                            )}

                            {errorMessage && String(errorMessage).trim() !== String(preview?.error || '').trim() && !hasAddressPaymentError && (
                                <div
                                    className={`${styles.cartErrorMessage} ${errorMessage.includes('فیلترشکن') ? styles.vpnError : ''}`}
                                    role="alert"
                                >
                                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                        <circle cx="12" cy="12" r="10"></circle>
                                        <line x1="12" y1="8" x2="12"></line>
                                        <line x1="12" y1="16" x2="12.01" y2="16"></line>
                                    </svg>
                                    {errorMessage.includes('فیلترشکن') ? (
                                        <>
                                            <span>فیلترشکن شما روشن است</span>
                                            <button
                                                type="button"
                                                onClick={handleRecheckVpn}
                                                disabled={isCheckingVpn}
                                            >
                                                {isCheckingVpn ? 'در حال بررسی...' : 'بررسی مجدد'}
                                            </button>
                                        </>
                                    ) : (
                                        <span>{errorMessage}</span>
                                    )}
                                </div>
                            )}

                            {!isCartEligible && (
                                <div className={styles.ownedItemsNotice} role="alert">
                                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                        <circle cx="12" cy="12" r="10"></circle>
                                        <line x1="12" y1="8" x2="12"></line>
                                        <line x1="12" y1="16" x2="12.01" y2="16"></line>
                                    </svg>
                                    <span>
                                        سبد شامل قلمی است که قابل پرداخت نیست. لطفاً آن را حذف کنید.
                                    </span>
                                </div>
                            )}

                            {/* پیام هشدار خاموش بودن VPN برای پرداخت آنلاین */}
                            {status === 'authenticated' && isCartEligible && !isPreviewLoading && !hasOwnedCartItems && !hasInvalidCartItems && !hasAddressPreviewError && !preview?.error && !isCartPaid && willPayOnline && (
                                <div className={styles.vpnNotice}>
                                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                                        <line x1="12" y1="8" x2="12" y2="12" />
                                        <line x1="12" y1="16" x2="12.01" y2="16" />
                                    </svg>
                                    <span>
                                        پیش از پرداخت، <strong>فیلترشکن (VPN)</strong> را خاموش کنید.
                                    </span>
                                </div>
                            )}

                            {(addressReadError || addressQuoteMismatch) && (
                                <div className={styles.cartErrorMessage} role="alert">
                                    آدرس و مبلغ ارسال هنوز همگام نشده‌اند. لطفاً اطلاعات را دوباره بررسی کنید.
                                </div>
                            )}
                            {/* دکمه پرداخت یا ادامه تسویه حساب */}
                            {(() => {
                                const freeActionLabel = !hasPhysicalProducts
                                    ? 'ثبت‌نام و دسترسی رایگان'
                                    : coursesAndChapters.length === 0
                                        ? 'ثبت سفارش رایگان'
                                        : 'ثبت سفارش و دسترسی رایگان';
                                const freeProcessingLabel = !hasPhysicalProducts
                                    ? 'در حال ثبت‌نام...'
                                    : 'در حال ثبت سفارش رایگان...';
                                const processingLabel = processingPhase === 'redirecting'
                                    ? 'در حال انتقال به نتیجه سفارش...'
                                    : processingPhase === 'checking_address'
                                        ? 'در حال بررسی اطلاعات ارسال...'
                                        : processingPhase === 'checking_cart'
                                            ? 'در حال بررسی قیمت سبد...'
                                            : processingPhase === 'checking_balance'
                                                ? 'در حال بررسی موجودی و سفارش...'
                                                : processingPhase === 'free'
                                                    ? freeProcessingLabel
                                                    : processingPhase === 'wallet'
                                                        ? 'در حال پرداخت با کیف نور...'
                                                        : processingPhase === 'gateway'
                                                            ? 'در حال اتصال به درگاه پرداخت...'
                                                            : 'در حال پردازش سفارش...';
                                const addressNeedsRetry = addressReadError || addressQuoteMismatch;
                                const isButtonDisabled = isProcessing ||
                                    status === 'loading' ||
                                    !isCartEligible ||
                                    hasInvalidCartItems ||
                                    hasOwnedCartItems ||
                                    isPreviewLoading ||
                                    (!addressNeedsRetry && isWalletLoading && effectivePrice > 0 && !isRetryOnlineCart) ||
                                    (!addressNeedsRetry && couponPending && !(isCartEligible && preview?.error));

                                const buttonLabel = isProcessing
                                    ? processingLabel
                                    : hasOwnedCartItems
                                        ? 'حذف دوره‌های خریداری‌شده برای ادامه'
                                        : status === 'loading'
                                            ? 'در حال بررسی...'
                                            : status !== 'authenticated'
                                                ? 'ورود به حساب و ادامه خرید'
                                                : !isCartEligible
                                                    ? 'حذف قلم غیرقابل‌پرداخت برای ادامه'
                                                    : hasInvalidCartItems
                                                        ? 'حذف قلم نامعتبر برای ادامه'
                                                        : isPreviewLoading
                                                            ? 'در حال بررسی قیمت...'
                                                            : addressNeedsRetry
                                                                    ? 'بررسی مجدد آدرس'
                                                            : hasAddressPreviewError
                                                                ? `${addressActionLabel} و ادامه پرداخت`
                                                                : isCartEligible && preview?.error
                                                                    ? 'بررسی و ادامه پرداخت'
                                                                    : couponPending
                                                                        ? 'در حال بررسی کد تخفیف...'
                                                                        : effectivePrice === 0
                                                                            ? freeActionLabel
                                                                            : isRetryOnlineCart
                                                                                ? 'پرداخت مجدد آنلاین'
                                                                                : isWalletLoading
                                                                                    ? 'در حال بررسی موجودی...'
                                                                                    : balance == null
                                                                                        ? 'ادامه پرداخت'
                                                                                        : isPendingReadyCurrent
                                                                                            ? 'تأیید مبلغ جدید و ادامه پرداخت'
                                                                                            : needsOnlinePayment
                                                                                                ? (isMultiGroup ? `پرداخت آنلاین و ثبت ${formatPrice(Math.max(cartGroups.length, preview?.data?.groups?.length || 0))} سفارش` : 'پرداخت آنلاین و خرید')
                                                                                                : (isMultiGroup ? `خرید با کیف نور (${formatPrice(Math.max(cartGroups.length, preview?.data?.groups?.length || 0))} سفارش)` : 'خرید با کیف نور');

                                return (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            if (status === 'loading') return;
                                            if (status !== 'authenticated') {
                                                openAuthModal();
                                                return;
                                            }
                                            if (addressReadError || addressQuoteMismatch) {
                                                reloadAddress();
                                                return;
                                            }
                                            if (hasAddressPreviewError) {
                                                openAddressModal('checkout');
                                                return;
                                            }
                                            handleStartPayment();
                                        }}
                                        disabled={isButtonDisabled}
                                        className={styles.checkoutButton}
                                    >
                                        {buttonLabel}
                                    </button>
                                );
                            })()}

                            {/* پیام امنیت */}
                            {status === 'authenticated' && isCartEligible && !hasOwnedCartItems && !hasInvalidCartItems && effectivePrice > 0 && !isCartPaid && (
                                <p className={styles.securityNote}>
                                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                        <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
                                        <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
                                    </svg>
                                    {hasSufficientNoor ? 'پرداخت مستقیم از کیف نور' : 'پرداخت امن و مطمئن'}
                                </p>
                            )}
                        </div>
                    </div>
                </aside>
            </div>
            </div>
            <AddressModal
                isOpen={isAddressModalOpen && addressForEdit?.ownerKey === addressOwnerKey}
                onClose={() => setIsAddressModalOpen(false)}
                key={addressOwnerKey}
                initialAddress={addressForEdit?.address ?? null}
                onSuccess={handleAddressSuccess}
                submitLabel={addressModalMode === 'checkout' ? 'ثبت آدرس و ادامه پرداخت' : 'ذخیره آدرس'}
            />
        </div>
    );
}
