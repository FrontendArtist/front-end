'use client';

/**
 * @file src/components/admin/Products/CoverCropModal.jsx
 * @description Non-destructive 16:9 cover crop editor modal (Pan + Zoom) for ProductForm.
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Crop, X, Check, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import {
    COVER_ASPECT,
    computeCoverFit,
    clampCropOffsets,
    cropStateToPercentages,
    percentagesToCropState,
    getCoverCropCanvasStyle,
} from '@/lib/coverCrop';
import styles from './CoverCropModal.module.scss';

const MIN_ZOOM = 1;
const MAX_ZOOM = 3;
const ZOOM_STEP = 0.05;

export default function CoverCropModal({
    isOpen,
    imageUrl,
    initialCrop = null,
    onApply,
    onReset,
    onClose,
}) {
    const frameRef = useRef(null);
    const dragRef = useRef(null);
    const restoredForOpenRef = useRef(false);

    const [frameSize, setFrameSize] = useState({ width: 0, height: 0 });
    const [naturalSize, setNaturalSize] = useState({ width: 0, height: 0 });
    const [zoom, setZoom] = useState(MIN_ZOOM);
    const [offset, setOffset] = useState({ offsetX: 0, offsetY: 0 });
    const [isDragging, setIsDragging] = useState(false);

    const measureFrame = useCallback(() => {
        const el = frameRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
            setFrameSize({ width: rect.width, height: rect.height });
        }
    }, []);

    useEffect(() => {
        if (!isOpen) {
            restoredForOpenRef.current = false;
            setIsDragging(false);
            dragRef.current = null;
            return undefined;
        }

        setZoom(MIN_ZOOM);
        setOffset({ offsetX: 0, offsetY: 0 });
        setNaturalSize({ width: 0, height: 0 });

        const rafId = requestAnimationFrame(measureFrame);
        let observer = null;
        if (typeof ResizeObserver !== 'undefined' && frameRef.current) {
            observer = new ResizeObserver(measureFrame);
            observer.observe(frameRef.current);
        } else {
            window.addEventListener('resize', measureFrame);
        }

        return () => {
            cancelAnimationFrame(rafId);
            if (observer) observer.disconnect();
            else window.removeEventListener('resize', measureFrame);
        };
    }, [isOpen, imageUrl, measureFrame]);

    useEffect(() => {
        if (!isOpen) return undefined;
        const handleKeyDown = (e) => {
            if (e.key === 'Escape') {
                onClose?.();
            }
        };
        const prevOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        window.addEventListener('keydown', handleKeyDown);
        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            document.body.style.overflow = prevOverflow;
        };
    }, [isOpen, onClose]);

    useEffect(() => {
        if (!isOpen || restoredForOpenRef.current) return;
        if (!frameSize.width || !frameSize.height || !naturalSize.width || !naturalSize.height) return;

        restoredForOpenRef.current = true;
        if (initialCrop) {
            const restored = percentagesToCropState({
                crop: initialCrop,
                frameW: frameSize.width,
                frameH: frameSize.height,
                natW: naturalSize.width,
                natH: naturalSize.height,
                minZoom: MIN_ZOOM,
                maxZoom: MAX_ZOOM,
            });
            setZoom(restored.zoom);
            setOffset({ offsetX: restored.offsetX, offsetY: restored.offsetY });
        } else {
            setZoom(MIN_ZOOM);
            setOffset({ offsetX: 0, offsetY: 0 });
        }
    }, [isOpen, initialCrop, frameSize.width, frameSize.height, naturalSize.width, naturalSize.height]);

    const applyZoom = useCallback(
        (nextZoomRaw) => {
            const nextZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number(nextZoomRaw) || MIN_ZOOM));
            setZoom(nextZoom);
            setOffset((prev) =>
                clampCropOffsets({
                    frameW: frameSize.width,
                    frameH: frameSize.height,
                    natW: naturalSize.width,
                    natH: naturalSize.height,
                    zoom: nextZoom,
                    offsetX: prev.offsetX,
                    offsetY: prev.offsetY,
                })
            );
        },
        [frameSize.width, frameSize.height, naturalSize.width, naturalSize.height]
    );

    const handleImageLoad = (e) => {
        const img = e.currentTarget;
        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
            setNaturalSize({ width: img.naturalWidth, height: img.naturalHeight });
        }
        measureFrame();
    };

    const handlePointerDown = (e) => {
        if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
        e.preventDefault();
        dragRef.current = {
            pointerId: e.pointerId,
            startX: e.clientX,
            startY: e.clientY,
            originX: offset.offsetX,
            originY: offset.offsetY,
        };
        setIsDragging(true);
        try {
            e.currentTarget.setPointerCapture?.(e.pointerId);
        } catch {
            // ignore pointer capture issues in unsupported environments
        }
    };

    const handlePointerMove = (e) => {
        if (!dragRef.current || dragRef.current.pointerId !== e.pointerId) return;
        const dx = e.clientX - dragRef.current.startX;
        const dy = e.clientY - dragRef.current.startY;
        const next = clampCropOffsets({
            frameW: frameSize.width,
            frameH: frameSize.height,
            natW: naturalSize.width,
            natH: naturalSize.height,
            zoom,
            offsetX: dragRef.current.originX + dx,
            offsetY: dragRef.current.originY + dy,
        });
        setOffset(next);
    };

    const handlePointerEnd = (e) => {
        if (!dragRef.current || (e.pointerId != null && dragRef.current.pointerId !== e.pointerId)) return;
        try {
            e.currentTarget.releasePointerCapture?.(e.pointerId);
        } catch {
            // ignore
        }
        dragRef.current = null;
        setIsDragging(false);
    };

    const handleWheel = (e) => {
        e.preventDefault();
        const delta = e.deltaY < 0 ? ZOOM_STEP * 2 : -ZOOM_STEP * 2;
        applyZoom(zoom + delta);
    };

    const handleApply = () => {
        const computed = cropStateToPercentages({
            frameW: frameSize.width || 160,
            frameH: frameSize.height || 160 / COVER_ASPECT,
            natW: naturalSize.width || 160,
            natH: naturalSize.height || 160 / COVER_ASPECT,
            zoom,
            offsetX: offset.offsetX,
            offsetY: offset.offsetY,
        });
        onApply?.(computed);
    };

    const handleResetCenter = () => {
        setZoom(MIN_ZOOM);
        setOffset({ offsetX: 0, offsetY: 0 });
        onReset?.();
    };

    if (!isOpen || !imageUrl || typeof document === 'undefined') {
        return null;
    }

    const { baseW, baseH } = computeCoverFit(
        frameSize.width,
        frameSize.height,
        naturalSize.width,
        naturalSize.height
    );
    const renderW = baseW * zoom;
    const renderH = baseH * zoom;
    const imageReady = renderW > 0 && renderH > 0;

    const currentCrop = imageReady
        ? cropStateToPercentages({
              frameW: frameSize.width,
              frameH: frameSize.height,
              natW: naturalSize.width,
              natH: naturalSize.height,
              zoom,
              offsetX: offset.offsetX,
              offsetY: offset.offsetY,
          })
        : null;
    const previewCanvasStyle = currentCrop ? getCoverCropCanvasStyle(currentCrop, null) : null;

    const imageInlineStyle = imageReady
        ? {
              width: `${renderW}px`,
              height: `${renderH}px`,
              left: `${(frameSize.width - renderW) / 2 + offset.offsetX}px`,
              top: `${(frameSize.height - renderH) / 2 + offset.offsetY}px`,
          }
        : undefined;

    return createPortal(
        <div
            className={styles.overlay}
            role="dialog"
            aria-modal="true"
            aria-labelledby="cover-crop-modal-title"
            onClick={() => onClose?.()}
        >
            <div className={styles.dialog} onClick={(e) => e.stopPropagation()}>
                <div className={styles.header}>
                    <div className={styles.headerTitleGroup}>
                        <span className={styles.headerIcon}>
                            <Crop size={18} aria-hidden="true" />
                        </span>
                        <div>
                            <h3 id="cover-crop-modal-title" className={styles.title}>
                                تنظیم کادر کاور محصول (16:9)
                            </h3>
                            <p className={styles.subtitle}>
                                تصویر را جابه‌جا یا بزرگ‌نمایی کنید؛ فایل اصلی در گالری دست‌نخورده می‌ماند.
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        className={styles.closeBtn}
                        onClick={() => onClose?.()}
                        aria-label="بستن پنجره برش کاور"
                    >
                        <X size={18} aria-hidden="true" />
                    </button>
                </div>

                <div className={styles.body}>
                    <div
                        className={`${styles.stage} ${isDragging ? styles['stage--dragging'] : ''}`}
                        dir="ltr"
                        onPointerDown={handlePointerDown}
                        onPointerMove={handlePointerMove}
                        onPointerUp={handlePointerEnd}
                        onPointerCancel={handlePointerEnd}
                        onWheel={handleWheel}
                    >
                        <div ref={frameRef} className={styles.cropFrame}>
                            <img
                                src={imageUrl}
                                alt="پیش‌نمایش برش کاور"
                                draggable={false}
                                onLoad={handleImageLoad}
                                className={`${styles.stageImage} ${!imageReady ? styles['stageImage--loading'] : ''}`}
                                style={imageInlineStyle}
                            />
                            <div className={styles.maskOverlay} aria-hidden="true" />
                            <div className={styles.gridOverlay} aria-hidden="true">
                                <span className={styles.gridLineH1} />
                                <span className={styles.gridLineH2} />
                                <span className={styles.gridLineV1} />
                                <span className={styles.gridLineV2} />
                            </div>
                        </div>
                    </div>

                    <div className={styles.sidePanel}>
                        <div className={styles.previewCard}>
                            <span className={styles.previewLabel}>پیش‌نمایش کارت محصول (16:9)</span>
                            <div className={styles.previewFrame}>
                                {previewCanvasStyle ? (
                                    <div className={styles.previewCanvas} style={previewCanvasStyle}>
                                        <img
                                            src={imageUrl}
                                            alt="پیش‌نمایش نهایی کاور"
                                            className={styles.previewCanvasImage}
                                            draggable={false}
                                        />
                                    </div>
                                ) : (
                                    <img
                                        src={imageUrl}
                                        alt="پیش‌نمایش نهایی کاور"
                                        className={styles.previewDefaultImage}
                                        draggable={false}
                                    />
                                )}
                            </div>
                        </div>

                        <div className={styles.zoomControl}>
                            <div className={styles.zoomHeader}>
                                <span className={styles.zoomLabel}>میزان بزرگ‌نمایی</span>
                                <span className={styles.zoomValue} dir="ltr">
                                    {Math.round(zoom * 100)}%
                                </span>
                            </div>
                            <div className={styles.zoomRow}>
                                <button
                                    type="button"
                                    className={styles.zoomBtn}
                                    onClick={() => applyZoom(zoom - ZOOM_STEP * 2)}
                                    disabled={zoom <= MIN_ZOOM}
                                    aria-label="کوچک‌نمایی"
                                >
                                    <ZoomOut size={15} aria-hidden="true" />
                                </button>
                                <input
                                    type="range"
                                    min={MIN_ZOOM}
                                    max={MAX_ZOOM}
                                    step={ZOOM_STEP}
                                    value={zoom}
                                    onChange={(e) => applyZoom(e.target.value)}
                                    className={styles.zoomSlider}
                                    aria-label="بزرگ‌نمایی کادر کاور"
                                    dir="ltr"
                                />
                                <button
                                    type="button"
                                    className={styles.zoomBtn}
                                    onClick={() => applyZoom(zoom + ZOOM_STEP * 2)}
                                    disabled={zoom >= MAX_ZOOM}
                                    aria-label="بزرگ‌نمایی"
                                >
                                    <ZoomIn size={15} aria-hidden="true" />
                                </button>
                            </div>
                        </div>

                        <p className={styles.helpText}>
                            با کشیدن تصویر داخل کادر، بخش دلخواه را دقیقاً در قاب قرار دهید. اسکرول موس نیز بزرگ‌نمایی را تغییر می‌دهد.
                        </p>
                    </div>
                </div>

                <div className={styles.footer}>
                    <button type="button" className={styles.btnReset} onClick={handleResetCenter}>
                        <RotateCcw size={15} aria-hidden="true" />
                        بازنشانی به مرکز
                    </button>
                    <div className={styles.footerActions}>
                        <button type="button" className={styles.btnCancel} onClick={() => onClose?.()}>
                            انصراف
                        </button>
                        <button type="button" className={styles.btnApply} onClick={handleApply}>
                            <Check size={16} aria-hidden="true" />
                            اعمال کادر
                        </button>
                    </div>
                </div>
            </div>
        </div>,
        document.body
    );
}
