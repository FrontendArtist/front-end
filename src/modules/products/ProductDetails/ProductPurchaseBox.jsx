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

/**
 * Coordinates live client availability, discount countdown expiry, and add-to-cart actions.
 * @param {{ product: object }} props
 */
export default function ProductPurchaseBox({ product }) {
  const {
    stock = 0,
    isAvailable = true,
    discountPercent = 0,
    originalPrice,
    discountUntil,
  } = product;

  const [liveStock, setLiveStock] = useState(stock);
  const [liveIsAvailable, setLiveIsAvailable] = useState(isAvailable);
  const [isDiscountExpired, setIsDiscountExpired] = useState(false);

  useEffect(() => {
    setLiveStock(stock);
    setLiveIsAvailable(isAvailable);
    setIsDiscountExpired(false);
  }, [stock, isAvailable, discountUntil]);

  const finalNoor =
    product.priceNoor ??
    (typeof product.price === 'object'
      ? product.price?.noor ?? product.price?.toman
      : product.price);
  const numOriginal =
    product.originalPriceNoor ??
    originalPrice ??
    (typeof product.price === 'object'
      ? product.price?.original ?? product.price?.originalNoor
      : finalNoor);

  const hasActiveDiscount =
    !isDiscountExpired && discountPercent > 0 && numOriginal > finalNoor;

  const effectiveStock = typeof liveStock === 'number' ? liveStock : stock;
  const effectiveAvailable =
    liveIsAvailable !== undefined ? liveIsAvailable : isAvailable;
  const stockStatus = getStockStatus(effectiveStock, effectiveAvailable);

  const handleAvailabilityChange = ({ stock: nextStock, isAvailable: nextAvailable }) => {
    if (typeof nextStock === 'number' || nextStock === null) {
      setLiveStock(nextStock);
    }
    if (typeof nextAvailable === 'boolean') {
      setLiveIsAvailable(nextAvailable);
    }
  };

  return (
    <div className={styles.purchaseCard}>
      <div className={styles.priceBox}>
        <div className={styles.priceTopRow}>
          <PriceWithHint
            price={hasActiveDiscount ? finalNoor : numOriginal}
            originalPrice={hasActiveDiscount ? numOriginal : null}
            size="lg"
          />
          {hasActiveDiscount && (
            <span className={styles.discountBadge}>
              ٪{formatPrice(discountPercent)} تخفیف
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
          onAvailabilityChange={handleAvailabilityChange}
          discountExpired={isDiscountExpired}
        />
      </div>
    </div>
  );
}
