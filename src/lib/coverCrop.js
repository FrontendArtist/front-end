/**
 * @file src/lib/coverCrop.js
 * @description Pure math & CSS helpers for non-destructive 16:9 product cover cropping.
 */

export const COVER_ASPECT = 16 / 9;

function round2(value) {
  return Math.round(value * 100) / 100;
}

/**
 * Validates and normalizes a coverCrop metadata object.
 * Returns null if missing or invalid.
 *
 * @param {unknown} raw
 * @returns {{ x: number, y: number, width: number, height: number, imageId: number|null } | null}
 */
export function normalizeCoverCrop(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }

  const x = Number(raw.x);
  const y = Number(raw.y);
  const width = Number(raw.width);
  const height = Number(raw.height);

  if (
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    x < 0 ||
    x > 100 ||
    y < 0 ||
    y > 100 ||
    width <= 0 ||
    width > 100 ||
    height <= 0 ||
    height > 100 ||
    x + width > 100.5 ||
    y + height > 100.5
  ) {
    return null;
  }

  let imageId = null;
  if (raw.imageId != null && raw.imageId !== '') {
    const parsedId = Number(raw.imageId);
    if (Number.isInteger(parsedId) && parsedId > 0) {
      imageId = parsedId;
    }
  }

  return {
    x: round2(x),
    y: round2(y),
    width: round2(width),
    height: round2(height),
    imageId,
  };
}

/**
 * Returns true if the given crop is valid and matches the current cover imageId
 * (or if either imageId is missing).
 *
 * @param {unknown} crop
 * @param {string|number|null|undefined} coverImageId
 * @returns {boolean}
 */
export function isCoverCropApplicable(crop, coverImageId) {
  const normalized = normalizeCoverCrop(crop);
  if (!normalized) return false;
  if (normalized.imageId == null || coverImageId == null) return true;
  return String(normalized.imageId) === String(coverImageId);
}

/**
 * Converts normalized crop metadata to CSS percentages for an inner `.cropCanvas`
 * element placed inside a 16:9 `position: relative; overflow: hidden` container.
 * Uses physical `left`/`top` so coordinates are unaffected by RTL layouts.
 *
 * @param {unknown} crop
 * @param {string|number|null|undefined} coverImageId
 * @returns {{ width: string, height: string, left: string, top: string } | null}
 */
export function getCoverCropCanvasStyle(crop, coverImageId) {
  const normalized = normalizeCoverCrop(crop);
  if (!isCoverCropApplicable(normalized, coverImageId)) return null;

  const { x, y, width, height } = normalized;
  return {
    width: `${(10000 / width).toFixed(4)}%`,
    height: `${(10000 / height).toFixed(4)}%`,
    left: `${(-((x / width) * 100)).toFixed(4)}%`,
    top: `${(-((y / height) * 100)).toFixed(4)}%`,
  };
}

/**
 * Computes the base image dimensions so that at zoom=1 the image completely covers
 * the crop frame (frameW x frameH) while preserving natural aspect ratio.
 *
 * @param {number} frameW
 * @param {number} frameH
 * @param {number} natW
 * @param {number} natH
 * @returns {{ baseW: number, baseH: number }}
 */
export function computeCoverFit(frameW, frameH, natW, natH) {
  if (
    !Number.isFinite(frameW) ||
    !Number.isFinite(frameH) ||
    !Number.isFinite(natW) ||
    !Number.isFinite(natH) ||
    frameW <= 0 ||
    frameH <= 0 ||
    natW <= 0 ||
    natH <= 0
  ) {
    return { baseW: 0, baseH: 0 };
  }

  const scale = Math.max(frameW / natW, frameH / natH);
  return {
    baseW: natW * scale,
    baseH: natH * scale,
  };
}

/**
 * Clamps pan offsets (px from center) so the zoomed image always covers the frame.
 *
 * @param {{ frameW: number, frameH: number, natW: number, natH: number, zoom: number, offsetX: number, offsetY: number }} params
 * @returns {{ offsetX: number, offsetY: number }}
 */
export function clampCropOffsets({ frameW, frameH, natW, natH, zoom, offsetX, offsetY }) {
  const { baseW, baseH } = computeCoverFit(frameW, frameH, natW, natH);
  if (baseW === 0 || baseH === 0) {
    return { offsetX: 0, offsetY: 0 };
  }

  const safeZoom = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  const maxOffsetX = Math.max(0, (baseW * safeZoom - frameW) / 2);
  const maxOffsetY = Math.max(0, (baseH * safeZoom - frameH) / 2);

  const clampedX = Math.min(maxOffsetX, Math.max(-maxOffsetX, Number.isFinite(offsetX) ? offsetX : 0));
  const clampedY = Math.min(maxOffsetY, Math.max(-maxOffsetY, Number.isFinite(offsetY) ? offsetY : 0));

  return { offsetX: clampedX, offsetY: clampedY };
}

/**
 * Converts interactive modal state (zoom + pixel offsets from center) into
 * percentage crop coordinates relative to the original image dimensions.
 *
 * @param {{ frameW: number, frameH: number, natW: number, natH: number, zoom: number, offsetX: number, offsetY: number }} params
 * @returns {{ x: number, y: number, width: number, height: number }}
 */
export function cropStateToPercentages({ frameW, frameH, natW, natH, zoom, offsetX, offsetY }) {
  const { baseW, baseH } = computeCoverFit(frameW, frameH, natW, natH);
  if (baseW === 0 || baseH === 0) {
    return { x: 0, y: 0, width: 100, height: 100 };
  }

  const safeZoom = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  const clamped = clampCropOffsets({ frameW, frameH, natW, natH, zoom: safeZoom, offsetX, offsetY });

  const renderW = baseW * safeZoom;
  const renderH = baseH * safeZoom;

  const imgLeft = (frameW - renderW) / 2 + clamped.offsetX;
  const imgTop = (frameH - renderH) / 2 + clamped.offsetY;

  const rawWidth = Math.min(100, Math.max(0.01, (frameW / renderW) * 100));
  const rawHeight = Math.min(100, Math.max(0.01, (frameH / renderH) * 100));
  const rawX = Math.min(100 - rawWidth, Math.max(0, (-imgLeft / renderW) * 100));
  const rawY = Math.min(100 - rawHeight, Math.max(0, (-imgTop / renderH) * 100));

  return {
    x: round2(rawX),
    y: round2(rawY),
    width: round2(rawWidth),
    height: round2(rawHeight),
  };
}

/**
 * Restores interactive modal state (zoom + pixel offsets) from persisted percentage crop metadata.
 *
 * @param {{ crop: unknown, frameW: number, frameH: number, natW: number, natH: number, minZoom?: number, maxZoom?: number }} params
 * @returns {{ zoom: number, offsetX: number, offsetY: number }}
 */
export function percentagesToCropState({ crop, frameW, frameH, natW, natH, minZoom = 1, maxZoom = 3 }) {
  const normalized = normalizeCoverCrop(crop);
  const { baseW, baseH } = computeCoverFit(frameW, frameH, natW, natH);
  if (!normalized || baseW === 0 || baseH === 0) {
    return { zoom: minZoom, offsetX: 0, offsetY: 0 };
  }

  const zoomFromW = (frameW / ((normalized.width / 100) * baseW));
  const zoomFromH = (frameH / ((normalized.height / 100) * baseH));
  const rawZoom = (zoomFromW + zoomFromH) / 2;
  const zoom = Math.min(maxZoom, Math.max(minZoom, Number.isFinite(rawZoom) ? rawZoom : minZoom));

  const renderW = baseW * zoom;
  const renderH = baseH * zoom;

  const imgLeft = -(normalized.x / 100) * renderW;
  const imgTop = -(normalized.y / 100) * renderH;

  const offsetX = imgLeft - (frameW - renderW) / 2;
  const offsetY = imgTop - (frameH - renderH) / 2;

  const clamped = clampCropOffsets({ frameW, frameH, natW, natH, zoom, offsetX, offsetY });
  return { zoom, offsetX: clamped.offsetX, offsetY: clamped.offsetY };
}
