'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useDisplayRate } from '@/context/DisplayRateContext';
import { formatPrice } from '@/lib/formatters';
import styles from './NoorRateBadge.module.scss';

/**
 * نشانگر نرخ تبدیل واحد پول «نور» به تومان همراه با پاپ‌اور توضیحی (هاور و کلیک)
 *
 * @param {object} props
 * @param {'rate'|'whatIsNoor'} [props.variant='rate'] - حالت نمایش («۱ نور = X تومان» یا «نور چیست؟»)
 * @param {'start'|'end'} [props.align='end'] - تراز افقی پاپ‌اور در چیدمان RTL
 * @param {string} [props.className] - کلاس سفارشی اختیاری
 */
export default function NoorRateBadge({ variant = 'rate', align = 'end', className = '' }) {
  const { tomanPerNoor } = useDisplayRate();
  const [isPinned, setIsPinned] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const wrapperRef = useRef(null);

  const numericRate = Number(tomanPerNoor);
  const hasValidRate = Number.isFinite(numericRate) && numericRate > 0;
  const isOpen = isPinned || isHovered;

  useEffect(() => {
    if (!isPinned) return undefined;

    const handlePointerDown = (event) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
        setIsPinned(false);
      }
    };

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setIsPinned(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isPinned]);

  const isWhatIsNoor = variant === 'whatIsNoor';

  if (!hasValidRate && !isWhatIsNoor) {
    return null;
  }

  const formattedRate = hasValidRate ? formatPrice(numericRate) : null;
  const alignClass = align === 'start' ? styles.popoverStart : styles.popoverEnd;
  const buttonLabel = isWhatIsNoor ? 'نور چیست؟' : `۱ نور = ${formattedRate} تومان`;
  const tooltipText = isWhatIsNoor
    ? (hasValidRate
      ? `«نور» واحد اعتبار و پرداخت در طرح الهی است که برای خرید محصولات، دوره‌ها و شارژ کیف پول استفاده می‌شود. در حال حاضر هر ۱ نور معادل ${formattedRate} تومان است و معادل تومانی آن در صفحه محصول و سبد خرید نمایش داده می‌شود.`
      : '«نور» واحد اعتبار و پرداخت در طرح الهی است که برای خرید محصولات، دوره‌ها و شارژ کیف پول استفاده می‌شود. معادل تومانی آن بر اساس نرخ روز در صفحه محصول و سبد خرید نمایش داده می‌شود.')
    : `«نور» واحد پرداخت در طرح الهی است. در حال حاضر هر ۱ نور معادل ${formattedRate} تومان است و معادل تومانی سفارش در صفحه محصول و سبد خرید نمایش داده می‌شود.`;

  return (
    <div
      ref={wrapperRef}
      className={`${styles.wrapper} ${className}`.trim()}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <button
        type="button"
        className={`${styles.badge} ${isOpen ? styles.badgeActive : ''}`.trim()}
        aria-expanded={isOpen}
        aria-haspopup="true"
        onClick={() => setIsPinned((prev) => !prev)}
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className={styles.icon}
        >
          <circle cx="12" cy="12" r="10" />
          <line x1="12" y1="16" x2="12" y2="12" />
          <line x1="12" y1="8" x2="12.01" y2="8" />
        </svg>
        <span>{buttonLabel}</span>
      </button>

      {isOpen && (
        <div
          role="tooltip"
          className={`${styles.popover} ${alignClass}`.trim()}
        >
          {tooltipText}
        </div>
      )}
    </div>
  );
}
