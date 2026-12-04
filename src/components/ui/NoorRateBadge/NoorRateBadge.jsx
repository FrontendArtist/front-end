'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useDisplayRate } from '@/context/DisplayRateContext';
import { formatPrice } from '@/lib/formatters';
import styles from './NoorRateBadge.module.scss';

/**
 * نشانگر نرخ تبدیل واحد پول «نور» به تومان همراه با پاپ‌اور توضیحی (هاور و کلیک)
 *
 * @param {object} props
 * @param {'start'|'end'} [props.align='end'] - تراز افقی پاپ‌اور در چیدمان RTL
 * @param {string} [props.className] - کلاس سفارشی اختیاری
 */
export default function NoorRateBadge({ align = 'end', className = '' }) {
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

  if (!hasValidRate) {
    return null;
  }

  const formattedRate = formatPrice(numericRate);
  const alignClass = align === 'start' ? styles.popoverStart : styles.popoverEnd;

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
        <span>{`۱ نور = ${formattedRate} تومان`}</span>
      </button>

      {isOpen && (
        <div
          role="tooltip"
          className={`${styles.popover} ${alignClass}`.trim()}
        >
          {`«نور» واحد پرداخت در طرح الهی است. در حال حاضر هر ۱ نور معادل ${formattedRate} تومان است ، معادل قیمت تومانی سفارش در صفحه محصول و سبد خرید نمایش داده می‌شود.`}
        </div>
      )}
    </div>
  );
}
