'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  ShoppingCart,
  Plus,
  Minus,
  Trash2,
  Clock,
  FileText,
  Ban,
  ArrowLeft,
} from 'lucide-react';
import { isSameCartItem } from '@/lib/cartItemIdentity';
import { checkProductAvailability } from '@/lib/client/productAvailability';
import { formatPrice } from '@/lib/formatters';
import { useCartStore } from '@/store/useCartStore';
import { useAccountOrderItems } from '@/hooks/useAccountOrders';
import styles from './ProductAddToCart.module.scss';

function ProductAddToCartInner({
  product,
  selectedVariant = null,
  onAvailabilityChange,
  discountExpired = false,
}) {
  const { id, documentId, slug, image, title, price, categories, stock, isAvailable } = product;
  const variantId = selectedVariant?.integrationId || null;
  const productIdentity = { type: 'product', id: variantId || id, productId: id, documentId, variantId };
  const displayTitle = selectedVariant?.title ? `${title} - ${selectedVariant.title}` : title;
  const activePriceSource = selectedVariant ? selectedVariant.price : price;
  const baseFormattedPrice = (typeof activePriceSource === 'object' ? (activePriceSource?.noor ?? activePriceSource?.toman) : activePriceSource) || 0;
  const activeOriginalSource = selectedVariant ? selectedVariant.originalPrice : product.originalPrice;
  const numOriginal = activeOriginalSource ?? (typeof activePriceSource === 'object' && activePriceSource?.original ? activePriceSource.original : baseFormattedPrice);
  const effectivePrice = discountExpired ? numOriginal : baseFormattedPrice;
  const effectiveDiscountPercent = discountExpired
    ? 0
    : ((selectedVariant ? selectedVariant.discountPercent : product.discountPercent) || 0);
  const activeStock = selectedVariant ? selectedVariant.stock : stock;
  const activeIsAvailable = selectedVariant
    ? (isAvailable !== false && selectedVariant.isAvailable !== false)
    : isAvailable;

  const [isHydrated, setIsHydrated] = useState(false);
  const [liveStock, setLiveStock] = useState(activeStock);
  const [liveIsAvailable, setLiveIsAvailable] = useState(activeIsAvailable);
  const [isCheckingStock, setIsCheckingStock] = useState(false);
  const [stockError, setStockError] = useState('');

  useEffect(() => {
    setIsHydrated(true);
  }, []);

  useEffect(() => {
    setLiveStock(activeStock);
    setLiveIsAvailable(activeIsAvailable);
    setStockError('');
  }, [activeStock, activeIsAvailable, variantId]);

  const orders = useAccountOrderItems();
  const pendingOrder = (() => {
    return orders.find((order) => {
      const oStatus = (order.orderStatus || order.attributes?.orderStatus || '').trim().toLowerCase();
      const pStatus = (order.paymentStatus || order.attributes?.paymentStatus || '').trim().toLowerCase();
      const isPaid = oStatus === 'paid' || pStatus === 'paid' || ['shipped', 'delivered'].includes(oStatus);
      if (isPaid) return false;

      const isRejected =
        oStatus === 'canceled' ||
        oStatus === 'cancelled' ||
        oStatus === 'rejected' ||
        pStatus === 'failed' ||
        pStatus === 'rejected';
      if (isRejected) return false;

      const isCardToCard = order.paymentMethod === 'card_to_card' || order.attributes?.paymentMethod === 'card_to_card';
      if (!isCardToCard) return false;

      const items = order.attributes?.items || order.items || [];
      const normalizedActiveVariantId = variantId ? String(variantId).trim().toLowerCase() : null;
      return items.some((item) => {
        const itemVariantId = item?.variantId ? String(item.variantId).trim().toLowerCase() : null;
        if (normalizedActiveVariantId) {
          if (itemVariantId) {
            return itemVariantId === normalizedActiveVariantId;
          }
          return String(item?.id || '').trim().toLowerCase() === normalizedActiveVariantId;
        }
        if (itemVariantId) {
          return false;
        }
        return (
          item.slug === slug ||
          String(item.id) === String(id) ||
          String(item.productId) === String(id)
        );
      });
    });
  })();

  const addItem = useCartStore((state) => state.addItem);
  const updateQuantity = useCartStore((state) => state.updateQuantity);
  const removeItem = useCartStore((state) => state.removeItemManually);

  const cartItem = useCartStore((state) =>
    state.items.find((item) => isSameCartItem(item, productIdentity))
  );
  const isInCart = isHydrated && !!cartItem;
  const currentQuantity = cartItem?.quantity || 0;

  const effectiveStock = typeof liveStock === 'number' ? liveStock : activeStock;
  const effectiveAvailable = liveIsAvailable !== undefined ? liveIsAvailable : activeIsAvailable;
  const isOutOfStock =
    effectiveAvailable === false ||
    (typeof effectiveStock === 'number' && effectiveStock <= 0);
  const isMaxStockReached =
    typeof effectiveStock === 'number' && currentQuantity >= effectiveStock;

  const syncLiveAvailability = async () => {
    setIsCheckingStock(true);
    setStockError('');
    try {
      const live = await checkProductAvailability({ slug, documentId, id, ...(variantId ? { variantId } : {}) });
      if (!live.fallback) {
        if (typeof live.stock === 'number' || live.stock === null) {
          setLiveStock(live.stock);
        }
        if (typeof live.isAvailable === 'boolean') {
          setLiveIsAvailable(live.isAvailable);
        }
        onAvailabilityChange?.({
          stock: live.stock,
          isAvailable: live.isAvailable,
        });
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
      setStockError('موجودی این محصول به اتمام رسیده است');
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

    const imageUrl =
      typeof image === 'string' && image.trim() !== ''
        ? image
        : image?.url || (product.images && product.images[0]?.url) || '/images/forempties2.png';

    const docId = documentId || product.documentId || String(id);
    const resolvedStock =
      typeof live.stock === 'number'
        ? live.stock
        : typeof effectiveStock === 'number'
        ? effectiveStock
        : null;

    addItem({
      ...productIdentity,
      documentId: docId,
      externalId: variantId || docId,
      externalCourseId: variantId || docId,
      variantTitle: selectedVariant?.title || null,
      slug,
      title: displayTitle,
      price: effectivePrice,
      originalPrice: numOriginal,
      discountPercent: effectiveDiscountPercent,
      image: imageUrl,
      stock: resolvedStock,
      shippingOrigin: product.shippingOrigin || null,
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
      setStockError('موجودی این محصول به اتمام رسیده است');
      return;
    }
    const currentItem = useCartStore.getState().items.find((item) => isSameCartItem(item, productIdentity));
    if (!currentItem) return;
    const nextQuantity = (Number(currentItem.quantity) || 1) + 1;
    if (typeof live.stock === 'number' && nextQuantity > live.stock) {
      setStockError(`حداکثر موجودی این محصول ${formatPrice(live.stock)} عدد است`);
      return;
    }
    updateQuantity(currentItem.id, nextQuantity, 'product');
  };

  const handleDecrement = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (currentQuantity > 1) {
      updateQuantity(cartItem.id, currentQuantity - 1, 'product');
    } else {
      removeItem(cartItem.id, 'product');
    }
  };

  if (isOutOfStock) {
    return (
      <div className={styles.wrapper}>
        <button
          type="button"
          disabled
          className={styles.outOfStockButton}
          aria-label="محصول ناموجود است"
        >
          <Ban size={18} aria-hidden="true" />
          <span>ناموجود در انبار</span>
        </button>
        {stockError && (
          <p role="alert" className={styles.stockError}>
            {stockError}
          </p>
        )}
      </div>
    );
  }

  if (isHydrated && pendingOrder) {
    const pStatus = (pendingOrder.paymentStatus || pendingOrder.attributes?.paymentStatus || '').trim().toLowerCase();
    const isVerification = pStatus === 'pending_verification';
    const targetUrl = `/profile/orders/${pendingOrder.documentId || pendingOrder.id}`;

    return (
      <div className={styles.wrapper}>
        <Link
          href={targetUrl}
          className={`${styles.pendingButton} ${!isVerification ? styles.pendingPayment : ''}`}
          title={
            isVerification
              ? 'سفارش شما در انتظار تأیید پرداخت توسط پشتیبانی است'
              : 'برای ارسال فیش واریز کلیک کنید'
          }
        >
          {isVerification ? <Clock size={18} aria-hidden="true" /> : <FileText size={18} aria-hidden="true" />}
          <span>{isVerification ? 'در حال بررسی پرداخت' : 'منتظر ارسال فیش'}</span>
        </Link>
      </div>
    );
  }

  return (
    <div className={styles.wrapper}>
      {!isHydrated || !isInCart ? (
        <button
          type="button"
          className={styles.addToCartButton}
          onClick={handleAddToCart}
          disabled={isCheckingStock}
          aria-label={`افزودن ${displayTitle} به سبد خرید`}
        >
          <ShoppingCart size={20} aria-hidden="true" />
          <span>{isCheckingStock ? 'در حال بررسی موجودی...' : 'افزودن به سبد خرید'}</span>
        </button>
      ) : (
        <div className={styles.inCartRow}>
          <div className={styles.quantityController}>
            <button
              type="button"
              className={styles.quantityButton}
              onClick={handleIncrement}
              disabled={isMaxStockReached || isCheckingStock}
              aria-label="افزایش تعداد"
              title={isMaxStockReached ? 'حداکثر موجودی' : 'افزایش'}
            >
              <Plus size={18} aria-hidden="true" />
            </button>
            <span className={styles.quantityDisplay} aria-live="polite">
              {formatPrice(currentQuantity)}
            </span>
            <button
              type="button"
              className={styles.quantityButton}
              onClick={handleDecrement}
              aria-label={currentQuantity === 1 ? 'حذف از سبد خرید' : 'کاهش تعداد'}
              title={currentQuantity === 1 ? 'حذف' : 'کاهش'}
            >
              {currentQuantity === 1 ? <Trash2 size={17} aria-hidden="true" /> : <Minus size={18} aria-hidden="true" />}
            </button>
          </div>

          <Link href="/cart" className={styles.viewCartLink}>
            <span>مشاهده سبد خرید</span>
            <ArrowLeft size={16} aria-hidden="true" />
          </Link>
        </div>
      )}

      {stockError && (
        <p role="alert" className={styles.stockError}>
          {stockError}
        </p>
      )}
    </div>
  );
}

/**
 * Product AddToCart Button & Quantity Controller Component.
 * @param {{
 *   product: object,
 *   onAvailabilityChange?: (availability: { stock?: number|null, isAvailable?: boolean }) => void,
 *   discountExpired?: boolean
 * }} props
 */
export default function ProductAddToCart(props) {
  if (!props.product) return null;
  return <ProductAddToCartInner {...props} />;
}
