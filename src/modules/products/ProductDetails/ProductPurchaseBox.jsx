'use client';

import { useState, useEffect } from 'react';
import { formatPrice } from '@/lib/formatters';
import DiscountCountdown from '@/components/ui/DiscountCountdown/DiscountCountdown';
import PriceWithHint from '@/components/ui/PriceWithHint/PriceWithHint';
import ProductAddToCart from '@/components/products/ProductAddToCart/ProductAddToCart';
import styles from './ProductDetails.module.scss';

function getStockStatus(stock, isAvailable) {
  if (!isAvailable || (typeof stock === 'number' && stock <= 0)) {
    return { label: 'ناموجود در انبار', variant: 'danger' };
  }
  if (typeof stock === 'number' && stock > 0 && stock <= 10) {
    return {
      label: `تنها ${formatPrice(stock)} عدد در انبار باقی مانده است`,
      variant: 'warning',
    };
  }
  return { label: 'موجود و آماده ارسال', variant: 'success' };
}

function resolveInitialVariant(variants) {
  if (!Array.isArray(variants) || variants.length === 0) return null;
  return (
    variants.find((v) => v.isDefault && v.isAvailable && v.stock > 0) ||
    variants.find((v) => v.isAvailable && v.stock > 0) ||
    variants.find((v) => v.isDefault) ||
    variants[0]
  );
}

/**
 * Coordinates variant selection, live client availability, discount countdown expiry, and add-to-cart actions.
 * @param {{ product: object }} props
 */
export default function ProductPurchaseBox({ product }) {
  const {
    stock = 0,
    isAvailable = true,
    discountPercent = 0,
    originalPrice,
    discountUntil,
    hasVariants: rawHasVariants = false,
    variantOptionLabel = 'انتخاب گزینه',
    variants = [],
  } = product;

  const hasVariants = Boolean(rawHasVariants && Array.isArray(variants) && variants.length > 0);
  const initialVariant = hasVariants ? resolveInitialVariant(variants) : null;

  const [selectedVariantId, setSelectedVariantId] = useState(
    () => initialVariant?.integrationId || initialVariant?.id || null
  );
  const [liveOverrides, setLiveOverrides] = useState({});
  const [isDiscountExpired, setIsDiscountExpired] = useState(false);

  useEffect(() => {
    const nextInitial = hasVariants ? resolveInitialVariant(variants) : null;
    setSelectedVariantId(nextInitial?.integrationId || nextInitial?.id || null);
    setLiveOverrides({});
    setIsDiscountExpired(false);
  }, [product.documentId, product.id, discountUntil, hasVariants]);

  const selectedVariant = hasVariants
    ? variants.find((v) => (v.integrationId || v.id) === selectedVariantId) || initialVariant
    : null;

  const activeKey = selectedVariant?.integrationId || selectedVariant?.id || '__base__';
  const activeLive = liveOverrides[activeKey];

  const baseStock = selectedVariant ? selectedVariant.stock : stock;
  const baseAvailable = selectedVariant
    ? isAvailable !== false && selectedVariant.isAvailable !== false
    : isAvailable;

  const finalNoor = selectedVariant
    ? selectedVariant.priceNoor ??
      (typeof selectedVariant.price === 'object'
        ? selectedVariant.price?.noor ?? selectedVariant.price?.toman
        : selectedVariant.price)
    : product.priceNoor ??
      (typeof product.price === 'object'
        ? product.price?.noor ?? product.price?.toman
        : product.price);

  const numOriginal = selectedVariant
    ? selectedVariant.originalPriceNoor ??
      selectedVariant.originalPrice ??
      (typeof selectedVariant.price === 'object'
        ? selectedVariant.price?.original ?? selectedVariant.price?.originalNoor
        : finalNoor)
    : product.originalPriceNoor ??
      originalPrice ??
      (typeof product.price === 'object'
        ? product.price?.original ?? product.price?.originalNoor
        : finalNoor);

  const effectiveDiscountPercent = selectedVariant
    ? (selectedVariant.discountPercent ?? discountPercent)
    : discountPercent;

  const hasActiveDiscount =
    !isDiscountExpired && effectiveDiscountPercent > 0 && numOriginal > finalNoor;

  const effectiveStock = typeof activeLive?.stock === 'number' ? activeLive.stock : baseStock;
  const effectiveAvailable =
    activeLive?.isAvailable !== undefined ? activeLive.isAvailable : baseAvailable;
  const stockStatus = getStockStatus(effectiveStock, effectiveAvailable);

  const handleAvailabilityChange = ({ stock: nextStock, isAvailable: nextAvailable }) => {
    setLiveOverrides((prev) => {
      const current = prev[activeKey] || {};
      return {
        ...prev,
        [activeKey]: {
          stock: typeof nextStock === 'number' || nextStock === null ? nextStock : current.stock,
          isAvailable: typeof nextAvailable === 'boolean' ? nextAvailable : current.isAvailable,
        },
      };
    });
  };

  return (
    <div className={styles.purchaseCard}>
      {hasVariants && (
        <div className={styles.variantSection}>
          <div className={styles.variantHeader}>
            <span className={styles.variantLabel}>{variantOptionLabel || 'انتخاب گزینه'}:</span>
            {selectedVariant?.title && (
              <span className={styles.variantSelectedName}>{selectedVariant.title}</span>
            )}
          </div>
          <div
            className={styles.variantList}
            role="radiogroup"
            aria-label={variantOptionLabel || 'انتخاب گزینه'}
          >
            {variants.map((variant) => {
              const vKey = variant.integrationId || variant.id;
              const isSelected = vKey === (selectedVariant?.integrationId || selectedVariant?.id);
              const vOverride = liveOverrides[vKey];
              const vStock = typeof vOverride?.stock === 'number' ? vOverride.stock : variant.stock;
              const vAvailable = vOverride?.isAvailable !== undefined
                ? vOverride.isAvailable
                : (isAvailable !== false && variant.isAvailable !== false);
              const isVariantOut = !vAvailable || (typeof vStock === 'number' && vStock <= 0);

              return (
                <button
                  key={vKey}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  className={`${styles.variantOption} ${isSelected ? styles['variantOption--active'] : ''} ${isVariantOut ? styles['variantOption--outOfStock'] : ''}`}
                  onClick={() => setSelectedVariantId(vKey)}
                >
                  <span className={styles.variantOptionTitle}>{variant.title}</span>
                  {isVariantOut && (
                    <span className={styles.variantOptionOutTag}>ناموجود</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className={styles.priceBox}>
        <div className={styles.priceTopRow}>
          <PriceWithHint
            price={hasActiveDiscount ? finalNoor : numOriginal}
            originalPrice={hasActiveDiscount ? numOriginal : null}
            size="lg"
          />
          {hasActiveDiscount && (
            <span className={styles.discountBadge}>
              ٪{formatPrice(effectiveDiscountPercent)} تخفیف
            </span>
          )}
        </div>
      </div>

      {hasActiveDiscount && discountUntil && (
        <div className={styles.countdownSection}>
          <DiscountCountdown
            targetDate={discountUntil}
            compact={false}
            onExpire={() => setIsDiscountExpired(true)}
          />
        </div>
      )}

      <div
        className={`${styles.stockBadge} ${styles[`stock--${stockStatus.variant}`]}`}
        role="status"
        aria-live="polite"
      >
        <span className={styles.stockDot} aria-hidden="true" />
        <span className={styles.stockLabel}>{stockStatus.label}</span>
      </div>

      <div className={styles.cartAction}>
        <ProductAddToCart
          product={product}
          selectedVariant={selectedVariant}
          onAvailabilityChange={handleAvailabilityChange}
          discountExpired={isDiscountExpired}
        />
      </div>
    </div>
  );
}
