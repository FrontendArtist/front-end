'use client';

import { useState, useEffect } from 'react';
import { Share2, Check } from 'lucide-react';
import styles from './ProductDetails.module.scss';

/**
 * Compact share button with Web Share API and clipboard fallback.
 * @param {{ title?: string }} props
 */
export default function ProductShareButton({ title = '' }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  const handleShare = async () => {
    const shareUrl = typeof window !== 'undefined' ? window.location.href : '';
    if (!shareUrl) return;

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, url: shareUrl });
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }

    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(shareUrl);
        setCopied(true);
      } catch {
        // Ignore clipboard permission errors silently
      }
    }
  };

  return (
    <button
      type="button"
      className={styles.shareButton}
      onClick={handleShare}
      aria-label="اشتراک‌گذاری محصول"
    >
      {copied ? <Check size={15} aria-hidden="true" /> : <Share2 size={15} aria-hidden="true" />}
      <span>{copied ? 'لینک کپی شد' : 'اشتراک‌گذاری'}</span>
    </button>
  );
}
