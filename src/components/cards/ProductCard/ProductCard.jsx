'use client';

import { useState, useEffect } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { isSameCartItem } from '@/lib/cartItemIdentity';
import { checkProductAvailability } from '@/lib/client/productAvailability';
import { useCartStore } from '@/store/useCartStore';
import DiscountCountdown from '@/components/ui/DiscountCountdown/DiscountCountdown';
import GradientBorderCard from '@/components/ui/GradientBorderCard/GradientBorderCard';
import PriceWithHint from '@/components/ui/PriceWithHint/PriceWithHint';
import { getCoverCropCanvasStyle } from '@/lib/coverCrop';
import styles from './ProductCard.module.scss';

/**
 * کامپوننت کارت محصول با قابلیت اضافه کردن به سبد خرید و نمایش تخفیف و تایمر شمارش معکوس
 */
const ProductCard = ({ product }) => {
  if (!product) return null;

  const {
    id,
    documentId,
    slug,
    image,
    coverImageId,
    coverCrop,
    title,
    price,
    originalPrice: rawOriginalPrice,
    discountPercent = 0,
    discountUntil,
    shortDescription,
    categories,
    stock,
    isAvailable,
    hasVariants: rawHasVariants = false,
    variants = [],
    shippingOrigin = null,
  } = product;

  const hasVariants = Boolean(rawHasVariants && Array.isArray(variants) && variants.length > 0);

  const formattedPrice = (typeof price === "object" ? price?.toman : price) || 0;
  const originalPrice = rawOriginalPrice ?? (typeof price === "object" && price?.original ? price.original : formattedPrice);
  const hasDiscount = discountPercent > 0 && originalPrice > formattedPrice;

  const [isHydrated, setIsHydrated] = useState(false);
  const [liveStock, setLiveStock] = useState(stock);
  const [liveIsAvailable, setLiveIsAvailable] = useState(isAvailable);
  const [isCheckingStock, setIsCheckingStock] = useState(false);
  const [stockError, setStockError] = useState('');

  useEffect(() => {
    setIsHydrated(true);
  }, []);

  useEffect(() => {
    setLiveStock(stock);
    setLiveIsAvailable(isAvailable);
  }, [stock, isAvailable]);

  const addItem = useCartStore((state) => state.addItem);
  const updateQuantity = useCartStore((state) => state.updateQuantity);
  const removeItem = useCartStore((state) => state.removeItemManually);

  const productIdentity = { type: 'product', id, documentId };
  const cartItem = useCartStore((state) => state.items.find((item) => isSameCartItem(item, productIdentity)));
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
      const subcategory = categories.find(cat => cat.parent && cat.parent.slug);
      if (subcategory && subcategory.parent) {
        categorySlug = subcategory.parent.slug;
        subcategorySlug = subcategory.slug;
      } else {
        const rootCategory = categories.find(cat => !cat.parent);
        if (rootCategory) {
          categorySlug = rootCategory.slug;
        }
      }
    }

    const docId = documentId || product.documentId || String(id);
    const resolvedStock = typeof live.stock === 'number'
      ? live.stock
      : (typeof effectiveStock === 'number' ? effectiveStock : null);
    const productToAdd = {
      ...productIdentity,
      documentId: docId,
      externalCourseId: docId,
      slug,
      title,
      price: formattedPrice,
      originalPrice: hasDiscount ? originalPrice : formattedPrice,
      discountPercent: hasDiscount ? discountPercent : 0,
      image: (typeof image === 'string' && image.trim() !== '') ? image : (image?.url || '/images/forempties2.png'),
      stock: resolvedStock,
      shippingOrigin: shippingOrigin || null,
      categorySlug,
      subcategorySlug,
    };

    addItem(productToAdd);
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
    const currentItem = useCartStore.getState().items.find((item) => isSameCartItem(item, productIdentity));
    if (!currentItem) return;
    const nextQuantity = (Number(currentItem.quantity) || 1) + 1;
    if (typeof live.stock === 'number' && nextQuantity > live.stock) {
      setStockError(`حداکثر موجودی این محصول ${live.stock} عدد است`);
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

  const constructProductUrl = () => {
    if (!categories || !Array.isArray(categories) || categories.length === 0) {
      return `/product/${slug}`;
    }

    const subcategory = categories.find(cat => cat.parent && cat.parent.slug);
    if (subcategory && subcategory.parent) {
      return `/products/${subcategory.parent.slug}/${subcategory.slug}/${slug}`;
    }

    const rootCategory = categories.find(cat => !cat.parent);
    if (rootCategory) {
      return `/products/${rootCategory.slug}/${slug}`;
    }

    return `/product/${slug}`;
  };

  const productUrl = constructProductUrl();
  const cropCanvasStyle = getCoverCropCanvasStyle(coverCrop, coverImageId ?? image?.id ?? null);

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

  return (
    <GradientBorderCard
      as={Link}
      wrapperProps={{ href: productUrl }}
      gradient="vertical"
      contentClassName={`${styles.productCard} card vertical-gradient`}
    >
      <div className={styles.imageWrapper}>
        {cropCanvasStyle ? (
          <div className={styles.cropCanvas} style={cropCanvasStyle} data-testid="product-cover-crop">
            <Image
              src={image?.url || '/images/placeholder.png'}
              alt={image?.alt || title}
              fill
              sizes="(max-width: 768px) 50vw, (max-width: 1200px) 33vw, 25vw"
              className={styles.croppedProductImage}
            />
          </div>
        ) : (
          <Image
            src={image?.url || '/images/placeholder.png'}
            alt={image?.alt || title}
            fill
            sizes="(max-width: 768px) 50vw, (max-width: 1200px) 33vw, 25vw"
            className={styles.productImage}
          />
        )}
        {hasDiscount && (
          <div className={styles.topBadges}>
            <span className={styles.discountBadge}>
              ٪{discountPercent} تخفیف
            </span>
            {discountUntil && (
              <DiscountCountdown targetDate={discountUntil} compact={true} />
            )}
          </div>
        )}
      </div>

      <div className={styles.cardContent}>
        <h3 className={`${styles.cardTitle} card-title`}>{title}</h3>

        <div className={styles.bottomSection}>
          {shippingOrigin?.label && (
            <span className={styles.originBadge}>ارسال از {shippingOrigin.label}</span>
          )}

          <div className={styles.footer}>
            <div className={styles.priceGroup}>
              {hasVariants && <span className={styles.priceFromLabel}>از</span>}
              <PriceWithHint
                price={formattedPrice}
                originalPrice={hasDiscount ? originalPrice : null}
                hideHint={true}
                size="sm"
              />
            </div>

            {isOutOfStock ? (
              <button
                className={styles.addToCartButton}
                disabled
                style={{ color: '#ffffff73', background: '#ffffff0d', borderColor: '#ffffff1f', boxShadow: 'none' }}
              >
                ناموجود
              </button>
            ) : hasVariants ? (
              <span className={styles.addToCartButton}>
                انتخاب گزینه
              </span>
            ) : !isHydrated || !isInCart ? (
              <button
                className={styles.addToCartButton}
                onClick={handleAddToCart}
                disabled={isCheckingStock}
                aria-label={`افزودن ${title} به سبد خرید`}
              >
                <CartIcon />
                خرید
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
          </div>
          {stockError && (
            <p role="alert" style={{ color: '#f87171', fontSize: '0.75rem', margin: '0.35rem 0 0' }}>
              {stockError}
            </p>
          )}
        </div>
      </div>
    </GradientBorderCard>
  );
};

export default ProductCard;
