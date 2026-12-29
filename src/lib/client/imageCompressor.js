/**
 * @file src/lib/client/imageCompressor.js
 * @description Client-side WebP compression and smart resizing for admin product uploads.
 * Runs completely in the browser so zero extra RAM is consumed on the server.
 */

export const IMAGE_COMPRESSION_PRESETS = {
  light: {
    id: 'light',
    label: 'سبک',
    description: 'حداکثر ۸۰۰ پیکسل، کیفیت ۷۲٪',
    maxDimension: 800,
    quality: 0.72,
  },
  balanced: {
    id: 'balanced',
    label: 'متعادل (پیشنهادی)',
    description: 'حداکثر ۱۰۰۰ پیکسل، کیفیت ۸۰٪',
    maxDimension: 1000,
    quality: 0.80,
  },
  high: {
    id: 'high',
    label: 'کیفیت بالا',
    description: 'حداکثر ۱۲۰۰ پیکسل، کیفیت ۸۶٪',
    maxDimension: 1200,
    quality: 0.86,
  },
};

export const DEFAULT_COMPRESSION_PRESET = 'balanced';

/**
 * Formats byte count to a compact human-readable size string (e.g., "112 KB", "1.15 MB").
 *
 * @param {number} bytes
 * @returns {string}
 */
export function formatFileSize(bytes) {
  const value = Number(bytes);
  if (!Number.isFinite(value) || value <= 0) return '0 B';
  if (value < 1024) return `${Math.round(value)} B`;
  const kb = value / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

function replaceExtWithWebp(fileName) {
  const safeName = typeof fileName === 'string' && fileName.trim() ? fileName.trim() : 'image';
  const lastDot = safeName.lastIndexOf('.');
  const baseName = lastDot > 0 ? safeName.slice(0, lastDot) : safeName;
  return `${baseName}.webp`;
}

function passthroughResult(file) {
  const size = file?.size || 0;
  return {
    file,
    originalSize: size,
    compressedSize: size,
    wasCompressed: false,
    width: null,
    height: null,
  };
}

async function loadImageSource(file) {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file);
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      cleanup: () => {
        if (typeof bitmap.close === 'function') bitmap.close();
      },
    };
  }

  if (typeof Image === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return null;
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = (err) => reject(err);
      el.src = objectUrl;
    });
    return {
      source: img,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      cleanup: () => {
        URL.revokeObjectURL(objectUrl);
      },
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

/**
 * Compresses and optionally downscales an image file to WebP using browser Canvas APIs.
 * Gracefully falls back to the original file if disabled, unsupported, animated/vector,
 * larger after encoding, or if any error occurs.
 *
 * @param {File} file
 * @param {{ enabled?: boolean, preset?: keyof typeof IMAGE_COMPRESSION_PRESETS }} [options]
 * @returns {Promise<{ file: File, originalSize: number, compressedSize: number, wasCompressed: boolean, width: number|null, height: number|null }>}
 */
export async function compressImageFile(file, { enabled = true, preset = DEFAULT_COMPRESSION_PRESET } = {}) {
  if (
    !enabled ||
    !file ||
    !file.type?.startsWith('image/') ||
    file.type === 'image/gif' ||
    file.type === 'image/svg+xml' ||
    typeof document === 'undefined'
  ) {
    return passthroughResult(file);
  }

  const presetConfig = IMAGE_COMPRESSION_PRESETS[preset] || IMAGE_COMPRESSION_PRESETS[DEFAULT_COMPRESSION_PRESET];
  const { maxDimension, quality } = presetConfig;

  let loaded = null;
  try {
    loaded = await loadImageSource(file);
    if (!loaded || !loaded.width || !loaded.height) {
      return passthroughResult(file);
    }

    const natW = loaded.width;
    const natH = loaded.height;
    const maxSide = Math.max(natW, natH);
    const scale = maxSide > maxDimension ? maxDimension / maxSide : 1;
    const targetW = Math.max(1, Math.round(natW * scale));
    const targetH = Math.max(1, Math.round(natH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;

    const ctx = canvas.getContext('2d');
    if (!ctx || typeof canvas.toBlob !== 'function') {
      return passthroughResult(file);
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(loaded.source, 0, 0, targetW, targetH);

    const blob = await new Promise((resolve) => {
      try {
        canvas.toBlob((result) => resolve(result), 'image/webp', quality);
      } catch {
        resolve(null);
      }
    });

    if (!blob || blob.size >= file.size) {
      return passthroughResult(file);
    }

    const compressedFile = new File([blob], replaceExtWithWebp(file.name), {
      type: blob.type || 'image/webp',
      lastModified: Date.now(),
    });

    return {
      file: compressedFile,
      originalSize: file.size,
      compressedSize: compressedFile.size,
      wasCompressed: true,
      width: targetW,
      height: targetH,
    };
  } catch {
    return passthroughResult(file);
  } finally {
    if (loaded?.cleanup) {
      try {
        loaded.cleanup();
      } catch {
        // ignore cleanup errors
      }
    }
  }
}
