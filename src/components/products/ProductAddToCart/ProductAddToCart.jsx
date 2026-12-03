'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import { isSameCartKey } from '@/lib/cartItemKey';
import { checkProductAvailability } from '@/lib/client/productAvailability';
import { useCartStore } from '@/store/useCartStore';
import { useAccountOrderItems } from '@/hooks/useAccountOrders';
import styles from './ProductAddToCart.module.scss';

/**
 * Product AddToCart Button & Quantity Controller Component
 * Implements client-side activation for Zustand cart store with hydration safety.
 *
 * @param {{ product: Object }} props
 */
export default function ProductAddToCart({ product }) {
    if (!product) return null;

    const { id, documentId, slug, image, title, price, categories, stock, isAvailable } = product;
    const formattedPrice = (typeof price === 'object' ? price?.toman : price) || 0;

    const [isHydrated, setIsHydrated] = useState(false);
    const [liveStock, setLiveStock] = useState(stock);
    const [liveIsAvailable, setLiveIsAvailable] = useState(isAvailable);
    const [isCheckingStock, setIsCheckingStock] = useState(false);
    const [stockError, setStockError] = useState('');
    const { status } = useSession();

    useEffect(() => {
        setIsHydrated(true);
    }, []);

    useEffect(() => {
        setLiveStock(stock);
        setLiveIsAvailable(isAvailable);
    }, [stock, isAvailable]);

    const orders = useAccountOrderItems();
  const pendingOrder = (() => {
        return orders.find((order) => {
            const oStatus = (order.orderStatus || order.attributes?.orderStatus || '').trim().toLowerCase();
            const pStatus = (order.paymentStatus || order.attributes?.paymentStatus || '').trim().toLowerCase();
            const isPaid = oStatus === 'paid' || pStatus === 'paid' || ['shipped', 'delivered'].includes(oStatus);
            if (isPaid) return false;

            const isRejected = oStatus === 'canceled' || oStatus === 'cancelled' || oStatus === 'rejected' || pStatus === 'failed' || pStatus === 'rejected';
            if (isRejected) return false;

            const isCardToCard = order.paymentMethod === 'card_to_card' || order.attributes?.paymentMethod === 'card_to_card';
            if (!isCardToCard) return false;

            const items = order.attributes?.items || order.items || [];
            return items.some((item) =>
                item.slug === slug ||
                String(item.id) === String(id) ||
                String(item.productId) === String(id)
            );
        });
    })();

    const addItem = useCartStore((state) => state.addItem);
    const updateQuantity = useCartStore((state) => state.updateQuantity);
    const removeItem = useCartStore((state) => state.removeItemManually);

    const cartItem = useCartStore((state) => state.items.find((item) => isSameCartKey(item, id, 'product')));
    const isInCart = isHydrated && !!cartItem;
    const currentQuantity = cartItem?.quantity || 0;

    const effectiveStock = typeof liveStock === 'number' ? liveStock : stock;
    const effectiveAvailable = liveIsAvailable !== undefined ? liveIsAvailable : isAvailable;
    const isOutOfStock = effectiveAvailable === false || (typeof effectiveStock === 'number' && effectiveStock <= 0);
    const isMaxStockReached = typeof effectiveStock === 'number' && currentQuantity >= effectiveStock;

    const syncLiveAvailability = async () => {
        setIsCheckingStock(true);
        setStockError('');
        try {
            const live = await checkProductAvailability({ slug, documentId, id });
            if (!live.fallback) {
                if (typeof live.stock === 'number' || live.stock === null) {
                    setLiveStock(live.stock);
                }
                if (typeof live.isAvailable === 'boolean') {
                    setLiveIsAvailable(live.isAvailable);
                }
            }
            return live;
        } finally {
            setIsCheckingStock(false);
        }
    };

    const handleAddToCart = async (e) => {
        e.preventDefault();
        e.stopPropagation();

        if (isOutOfStock || isCheckingStock) return;

        const live = await syncLiveAvailability();
        if (!live.available || (typeof live.stock === 'number' && live.stock <= 0)) {
            setStockError('موجودی این محصول به اتمام رسید');
            return;
        }

        let categorySlug = null;
        let subcategorySlug = null;

        if (categories && Array.isArray(categories) && categories.length > 0) {
            const subcategory = categories.find((cat) => cat.parent && cat.parent.slug);
            if (subcategory && subcategory.parent) {
                categorySlug = subcategory.parent.slug;
                subcategorySlug = subcategory.slug;
            } else {
                const rootCategory = categories.find((cat) => !cat.parent);
                if (rootCategory) {
                    categorySlug = rootCategory.slug;
                }
            }
        }

        const imageUrl = (typeof image === 'string' && image.trim() !== '')
            ? image
            : (image?.url || (product.images && product.images[0]?.url) || '/images/forempties2.png');
        const numOriginal = product.originalPrice ?? (typeof price === 'object' && price?.original ? price.original : formattedPrice);

        const docId = documentId || product.documentId || String(id);
        const resolvedStock = typeof live.stock === 'number'
            ? live.stock
            : (typeof effectiveStock === 'number' ? effectiveStock : null);
        addItem({
            id,
            documentId: docId,
            externalCourseId: docId,
            slug,
            title,
            price: formattedPrice,
            originalPrice: numOriginal,
            discountPercent: product.discountPercent || 0,
            image: imageUrl,
            type: 'product',
            stock: resolvedStock,
            categorySlug,
            subcategorySlug,
        });
    };

    const handleIncrement = async (e) => {
        e.preventDefault();
        e.stopPropagation();

        if (isMaxStockReached || isCheckingStock) return;

        const live = await syncLiveAvailability();
        if (!live.available || (typeof live.stock === 'number' && live.stock <= 0)) {
            setStockError('موجودی این محصول به اتمام رسید');
            return;
        }
        if (typeof live.stock === 'number' && currentQuantity + 1 > live.stock) {
            setStockError(`حداکثر موجودی این محصول ${live.stock} عدد است`);
            return;
        }
        updateQuantity(id, currentQuantity + 1, 'product');
    };

    const handleDecrement = (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (currentQuantity > 1) {
            updateQuantity(id, currentQuantity - 1, 'product');
        } else {
            removeItem(id, 'product');
        }
    };

    const CartIcon = () => (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="9" cy="21" r="1"></circle>
            <circle cx="20" cy="21" r="1"></circle>
            <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"></path>
        </svg>
    );

    const PlusIcon = () => (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <line x1="12" y1="5" x2="12" y2="19"></line>
            <line x1="5" y1="12" x2="19" y2="12"></line>
        </svg>
    );

    const MinusIcon = () => (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <line x1="5" y1="12" x2="19" y2="12"></line>
        </svg>
    );

    const TrashIcon = () => (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="3 6 5 6 21 6"></polyline>
            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
        </svg>
    );

    if (isOutOfStock) {
        if (stockError) {
            return (
                <div className={styles.wrapper}>
                    <p role="alert" style={{ color: '#f87171', fontSize: '0.875rem', margin: 0 }}>
                        {stockError}
                    </p>
                </div>
            );
        }
        return (
            <div >
                
            </div>
        );
    }

    // در صورتی که سفارش کارت‌به‌کارت در انتظار بررسی یا ارسال فیش باشد
    if (isHydrated && pendingOrder) {
        const pStatus = (pendingOrder.paymentStatus || pendingOrder.attributes?.paymentStatus || '').trim().toLowerCase();
        const isVerification = pStatus === 'pending_verification';
        const targetUrl = `/profile/orders/${pendingOrder.documentId || pendingOrder.id}`;

        return (
            <div className={styles.wrapper}>
                <Link
                    href={targetUrl}
                    className={`${styles.pendingButton} ${!isVerification ? styles.pendingPayment : ''}`}
                    title={isVerification ? 'سفارش شما در انتظار تأیید پرداخت توسط پشتیبانی است' : 'برای ارسال فیش واریز کلیک کنید'}
                >
                    {isVerification ? (
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <circle cx="12" cy="12" r="10"></circle>
                            <polyline points="12 6 12 12 16 14"></polyline>
                        </svg>
                    ) : (
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                            <polyline points="14 2 14 8 20 8"></polyline>
                            <line x1="12" y1="18" x2="12" y2="12"></line>
                            <line x1="9" y1="15" x2="15" y2="15"></line>
                        </svg>
                    )}
                    <span>{isVerification ? 'در حال بررسی پرداخت' : 'منتظر ارسال فیش'}</span>
                </Link>
            </div>
        );
    }

    return (
        <div className={styles.wrapper}>
            {!isHydrated || !isInCart ? (
                <button
                    className={styles.addToCartButton}
                    onClick={handleAddToCart}
                    disabled={isCheckingStock}
                    aria-label={`افزودن ${title} به سبد خرید`}
                >
                    <CartIcon />
                    افزودن به سبد خرید
                </button>
            ) : (
                <div className={styles.quantityController}>
                    <button
                        className={styles.quantityButton}
                        onClick={handleIncrement}
                        disabled={isMaxStockReached || isCheckingStock}
                        aria-label="افزایش تعداد"
                        title={isMaxStockReached ? "حداکثر موجودی" : "افزایش"}
                    >
                        <PlusIcon />
                    </button>
                    <span className={styles.quantityDisplay}>{currentQuantity}</span>
                    <button
                        className={styles.quantityButton}
                        onClick={handleDecrement}
                        aria-label={currentQuantity === 1 ? "حذف از سبد خرید" : "کاهش تعداد"}
                        title={currentQuantity === 1 ? "حذف" : "کاهش"}
                    >
                        {currentQuantity === 1 ? <TrashIcon /> : <MinusIcon />}
                    </button>
                </div>
            )}
            {stockError && (
                <p role="alert" style={{ color: '#f87171', fontSize: '0.875rem', margin: '0.35rem 0 0' }}>
                    {stockError}
                </p>
            )}
        </div>
    );
}
