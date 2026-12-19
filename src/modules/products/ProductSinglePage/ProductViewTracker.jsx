'use client';

import { useEffect } from 'react';

function getLocalDateKey() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default function ProductViewTracker({ documentId }) {
  useEffect(() => {
    if (!documentId || typeof window === 'undefined') return;

    const storageKey = `product_view_${documentId}`;
    const today = getLocalDateKey();

    try {
      if (window.localStorage.getItem(storageKey) === today) {
        return;
      }
      window.localStorage.setItem(storageKey, today);
    } catch {
      // Ignore storage errors (private browsing, quota, disabled storage).
    }

    fetch('/api/products/view', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ documentId }),
      keepalive: true,
    }).catch(() => {});
  }, [documentId]);

  return null;
}
