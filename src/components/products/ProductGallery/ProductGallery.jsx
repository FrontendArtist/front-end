'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import Image from 'next/image';
import { Package, Maximize2, X, ChevronRight, ChevronLeft } from 'lucide-react';
import { isPlaceholderImageUrl } from '@/lib/productPageHelpers';
import styles from './ProductGallery.module.scss';

/**
 * Interactive product image gallery with placeholder handling and lightbox zoom.
 * @param {{
 *   images?: Array<{ url: string, alt?: string }>,
 *   productTitle?: string
 * }} props
 */
export default function ProductGallery({ images = [], productTitle = '' }) {
  const validImages = useMemo(
    () => (Array.isArray(images) ? images.filter((img) => !isPlaceholderImageUrl(img?.url)) : []),
    [images]
  );

  const [selectedIndex, setSelectedIndex] = useState(0);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);

  useEffect(() => {
    setSelectedIndex(0);
    setIsLightboxOpen(false);
  }, [images]);

  const totalImages = validImages.length;
  const safeIndex = totalImages > 0 ? Math.min(selectedIndex, totalImages - 1) : 0;
  const selectedImage = totalImages > 0 ? validImages[safeIndex] : null;

  const handlePrev = useCallback(() => {
    if (totalImages <= 1) return;
    setSelectedIndex((prev) => (prev - 1 + totalImages) % totalImages);
  }, [totalImages]);

  const handleNext = useCallback(() => {
    if (totalImages <= 1) return;
    setSelectedIndex((prev) => (prev + 1) % totalImages);
  }, [totalImages]);

  useEffect(() => {
    if (!isLightboxOpen) return undefined;

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setIsLightboxOpen(false);
      } else if (e.key === 'ArrowLeft') {
        handleNext();
      } else if (e.key === 'ArrowRight') {
        handlePrev();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [isLightboxOpen, handleNext, handlePrev]);

  if (!selectedImage) {
    return (
      <div className={styles.gallery}>
        <div className={styles.placeholder} role="img" aria-label={productTitle || 'تصویر محصول ثبت نشده است'}>
          <div className={styles.placeholderInner}>
            <Package className={styles.placeholderIcon} strokeWidth={1.35} aria-hidden="true" />
            <span className={styles.placeholderText}>تصویر محصول ثبت نشده است</span>
          </div>
        </div>
      </div>
    );
  }

  const resolvedAlt = selectedImage.alt || productTitle || 'تصویر محصول';

  return (
    <div className={styles.gallery}>
      <div className={styles.mainImageWrapper}>
        <button
          type="button"
          className={styles.mainImageTrigger}
          onClick={() => setIsLightboxOpen(true)}
          aria-label="بزرگ‌نمایی تصویر محصول"
        >
          <Image
            key={selectedImage.url}
            src={selectedImage.url}
            alt={resolvedAlt}
            fill
            sizes="(max-width: 768px) 100vw, 45vw"
            className={styles.mainImage}
            priority
          />
          <span className={styles.zoomBadge} aria-hidden="true">
            <Maximize2 size={15} />
          </span>
        </button>
      </div>

      {totalImages > 1 && (
        <div className={styles.thumbnails} role="list" aria-label="تصاویر کوچک محصول">
          {validImages.map((image, index) => {
            const isActive = index === safeIndex;
            return (
              <button
                key={`${image.url}-${index}`}
                type="button"
                className={`${styles.thumbnail} ${isActive ? styles.active : ''}`}
                onClick={() => setSelectedIndex(index)}
                aria-label={`نمایش تصویر ${index + 1}`}
                aria-pressed={isActive}
              >
                <Image
                  src={image.url}
                  alt={image.alt || `${productTitle || 'تصویر محصول'} - ${index + 1}`}
                  fill
                  sizes="88px"
                  className={styles.thumbnailImage}
                />
              </button>
            );
          })}
        </div>
      )}

      {isLightboxOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className={styles.lightboxOverlay}
            role="dialog"
            aria-modal="true"
            aria-label={resolvedAlt}
            onClick={() => setIsLightboxOpen(false)}
          >
            <div className={styles.lightboxDialog} onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                className={styles.lightboxClose}
                onClick={() => setIsLightboxOpen(false)}
                aria-label="بستن بزرگ‌نمایی"
              >
                <X size={20} />
              </button>

              {totalImages > 1 && (
                <>
                  <button
                    type="button"
                    className={`${styles.lightboxNav} ${styles.lightboxPrev}`}
                    onClick={handlePrev}
                    aria-label="تصویر قبلی"
                  >
                    <ChevronRight size={22} />
                  </button>
                  <button
                    type="button"
                    className={`${styles.lightboxNav} ${styles.lightboxNext}`}
                    onClick={handleNext}
                    aria-label="تصویر بعدی"
                  >
                    <ChevronLeft size={22} />
                  </button>
                </>
              )}

              <div className={styles.lightboxImageFrame}>
                <Image
                  src={selectedImage.url}
                  alt={resolvedAlt}
                  fill
                  sizes="90vw"
                  className={styles.lightboxImage}
                />
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
