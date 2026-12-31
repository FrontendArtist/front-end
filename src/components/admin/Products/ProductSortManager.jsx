'use client';

import { useState, useMemo, useCallback, useRef } from 'react';
import Link from 'next/link';
import {
    GripVertical,
    ArrowUp,
    ArrowDown,
    ChevronsUp,
    Save,
    RotateCcw,
    Info,
    Eye,
    Image as ImageIcon,
    Package,
    CheckCircle2,
    XCircle,
} from 'lucide-react';
import AdminSearch from '../Shared/AdminSearch';
import AdminBadge from '../Shared/AdminBadge';
import AdminButton from '../Shared/AdminButton';
import { saveProductOrder } from '@/lib/client/admin/productsClient';
import { STRAPI_API_URL } from '@/lib/api';
import styles from './ProductSortManager.module.scss';

const STRAPI_URL = STRAPI_API_URL;
const faNum = new Intl.NumberFormat('fa-IR');

function moveArrayItem(list, fromIndex, toIndex) {
    if (fromIndex === toIndex) return list;
    if (fromIndex < 0 || fromIndex >= list.length) return list;
    const clampedTo = Math.max(0, Math.min(list.length - 1, toIndex));
    if (fromIndex === clampedTo) return list;
    const next = list.slice();
    const [item] = next.splice(fromIndex, 1);
    next.splice(clampedTo, 0, item);
    return next;
}

function listsHaveSameOrder(a, b) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
        if (a[i].documentId !== b[i].documentId) return false;
    }
    return true;
}

function RankInput({ position, maxPosition, productTitle, disabled, onCommit }) {
    const [draft, setDraft] = useState(null);

    const handleCommit = () => {
        if (draft === null) return;
        const parsed = parseInt(draft, 10);
        setDraft(null);
        if (Number.isFinite(parsed)) {
            const clamped = Math.max(1, Math.min(maxPosition, parsed));
            if (clamped !== position) {
                onCommit(clamped - 1);
            }
        }
    };

    return (
        <input
            type="number"
            min={1}
            max={maxPosition}
            className={styles.rankInput}
            aria-label={`رتبه محصول ${productTitle}`}
            value={draft !== null ? draft : String(position)}
            disabled={disabled}
            dir="ltr"
            onChange={(e) => setDraft(e.target.value)}
            onBlur={handleCommit}
            onKeyDown={(e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    handleCommit();
                    e.currentTarget.blur();
                } else if (e.key === 'Escape') {
                    setDraft(null);
                    e.currentTarget.blur();
                }
            }}
        />
    );
}

export default function ProductSortManager({ initialProducts = [] }) {
    const [savedOrder, setSavedOrder] = useState(() => initialProducts);
    const [items, setItems] = useState(() => initialProducts);
    const [searchQuery, setSearchQuery] = useState('');
    const [isSaving, setIsSaving] = useState(false);
    const [draggedId, setDraggedId] = useState(null);
    const [dropTargetId, setDropTargetId] = useState(null);
    const [toasts, setToasts] = useState([]);
    const dragIdRef = useRef(null);

    const addToast = useCallback((message, type = 'success') => {
        const id = Date.now() + Math.random();
        setToasts((prev) => [...prev, { id, message, type }]);
        setTimeout(() => {
            setToasts((prev) => prev.filter((t) => t.id !== id));
        }, 3500);
    }, []);

    const isFiltered = searchQuery.trim().length > 0;
    const isDirty = useMemo(() => !listsHaveSameOrder(items, savedOrder), [items, savedOrder]);

    const visibleEntries = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return items
            .map((product, index) => ({ product, index }))
            .filter(({ product }) => {
                if (!q) return true;
                return (
                    product.title?.toLowerCase().includes(q) ||
                    product.slug?.toLowerCase().includes(q)
                );
            });
    }, [items, searchQuery]);

    const handleMove = useCallback((fromIndex, toIndex) => {
        setItems((prev) => moveArrayItem(prev, fromIndex, toIndex));
    }, []);

    const handleReset = useCallback(() => {
        setItems(savedOrder);
        addToast('تغییرات بازنشانی شد', 'info');
    }, [savedOrder, addToast]);

    const handleSave = useCallback(async () => {
        if (isSaving || items.length === 0) return;
        setIsSaving(true);
        try {
            const payload = items.map((product, idx) => ({
                documentId: product.documentId,
                displayOrder: idx + 1,
            }));
            await saveProductOrder(payload);
            const updated = items.map((product, idx) => ({
                ...product,
                displayOrder: idx + 1,
            }));
            setSavedOrder(updated);
            setItems(updated);
            addToast('چیدمان محصولات با موفقیت ذخیره شد', 'success');
        } catch (err) {
            addToast(err.message || 'خطا در ذخیره چیدمان محصولات', 'error');
        } finally {
            setIsSaving(false);
        }
    }, [isSaving, items, addToast]);

    const handleDragStart = (e, documentId) => {
        if (isFiltered || isSaving) {
            e.preventDefault();
            return;
        }
        dragIdRef.current = documentId;
        setDraggedId(documentId);
        e.dataTransfer.effectAllowed = 'move';
        try {
            e.dataTransfer.setData('text/plain', documentId);
        } catch {
            // Ignore in environments that block dataTransfer mutation.
        }
    };

    const handleDragOver = (e, targetId) => {
        if (isFiltered || isSaving) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        if (dropTargetId !== targetId && dragIdRef.current !== targetId) {
            setDropTargetId(targetId);
        }
    };

    const handleDrop = (e, targetId) => {
        e.preventDefault();
        const sourceId = dragIdRef.current || e.dataTransfer?.getData('text/plain');
        dragIdRef.current = null;
        setDraggedId(null);
        setDropTargetId(null);
        if (!sourceId || sourceId === targetId || isFiltered || isSaving) return;

        setItems((prev) => {
            const fromIdx = prev.findIndex((p) => p.documentId === sourceId);
            const toIdx = prev.findIndex((p) => p.documentId === targetId);
            return moveArrayItem(prev, fromIdx, toIdx);
        });
    };

    const handleDragEnd = () => {
        dragIdRef.current = null;
        setDraggedId(null);
        setDropTargetId(null);
    };

    return (
        <>
            <div className={styles.sortCard}>
                <div className={styles.toolbar}>
                    <div className={styles.toolbarMeta}>
                        <span className={styles.toolbarCount}>
                            نمایش {faNum.format(visibleEntries.length)} از {faNum.format(items.length)} محصول
                        </span>
                        {isDirty && (
                            <span className={styles.dirtyBadge}>تغییرات ذخیره نشده</span>
                        )}
                    </div>

                    <div className={styles.toolbarControls}>
                        <AdminSearch
                            className={styles.toolbarSearch}
                            placeholder="جستجو (نام، اسلاگ)..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                        />
                        <div className={styles.toolbarActions}>
                            <AdminButton
                                type="button"
                                variant="secondary"
                                icon={RotateCcw}
                                disabled={!isDirty || isSaving}
                                onClick={handleReset}
                            >
                                بازنشانی تغییرات
                            </AdminButton>
                            <AdminButton
                                type="button"
                                variant="primary"
                                icon={Save}
                                disabled={!isDirty || isSaving || items.length === 0}
                                onClick={handleSave}
                            >
                                {isSaving ? 'در حال ذخیره...' : 'ذخیره چیدمان'}
                            </AdminButton>
                        </div>
                    </div>
                </div>

                <div className={styles.hintBanner}>
                    <Info size={16} className={styles.hintIcon} aria-hidden="true" />
                    <span>
                        محصولات ناموجود همیشه به‌صورت خودکار در انتهای لیست فروشگاه نمایش داده می‌شوند و ترتیب شما ابتدا روی محصولات موجود اعمال می‌شود.
                    </span>
                </div>

                {isFiltered && (
                    <div className={styles.searchNotice}>
                        <Info size={14} aria-hidden="true" />
                        <span>
                            هنگام جستجو، جابجایی با درگ غیرفعال است؛ می‌توانید از کادر شماره رتبه یا دکمه‌های جابجایی استفاده کنید.
                        </span>
                    </div>
                )}

                {visibleEntries.length === 0 ? (
                    <div className={styles.emptyState}>
                        <Package size={32} aria-hidden="true" />
                        <p>محصولی برای چیدمان یافت نشد.</p>
                    </div>
                ) : (
                    <ul className={styles.list} aria-label="لیست چیدمان محصولات">
                        {visibleEntries.map(({ product, index }) => {
                            const position = index + 1;
                            const rawImgUrl = product.images?.[0]?.url;
                            const imgUrl = rawImgUrl
                                ? (rawImgUrl.startsWith('http') ? rawImgUrl : `${STRAPI_URL}${rawImgUrl}`)
                                : null;
                            const categoryName = product.categories?.[0]?.name || 'بدون دسته';
                            const isPublished = Boolean(product.publishedAt);
                            const isInStock = product.inStock !== false;
                            const isDragging = draggedId === product.documentId;
                            const isDropTarget = dropTargetId === product.documentId;

                            const rowClasses = [
                                styles.row,
                                !isInStock ? styles.rowOutOfStock : '',
                                isDragging ? styles.rowDragging : '',
                                isDropTarget ? styles.rowDropTarget : '',
                            ].filter(Boolean).join(' ');

                            return (
                                <li
                                    key={product.documentId}
                                    className={rowClasses}
                                    draggable={!isFiltered && !isSaving}
                                    onDragStart={(e) => handleDragStart(e, product.documentId)}
                                    onDragOver={(e) => handleDragOver(e, product.documentId)}
                                    onDrop={(e) => handleDrop(e, product.documentId)}
                                    onDragEnd={handleDragEnd}
                                    data-document-id={product.documentId}
                                >
                                    <span
                                        className={`${styles.dragHandle} ${isFiltered || isSaving ? styles.dragHandleDisabled : ''}`}
                                        aria-hidden="true"
                                        title={isFiltered ? 'در حالت جستجو درگ غیرفعال است' : 'بکشید و رها کنید'}
                                    >
                                        <GripVertical size={18} />
                                    </span>

                                    <div className={styles.rankBox}>
                                        <RankInput
                                            position={position}
                                            maxPosition={items.length}
                                            productTitle={product.title}
                                            disabled={isSaving}
                                            onCommit={(targetIndex) => handleMove(index, targetIndex)}
                                        />
                                    </div>

                                    <div className={styles.thumbWrap}>
                                        {imgUrl ? (
                                            <img
                                                src={imgUrl}
                                                alt={product.title}
                                                className={styles.thumb}
                                                loading="lazy"
                                            />
                                        ) : (
                                            <ImageIcon size={18} className={styles.thumbPlaceholder} aria-hidden="true" />
                                        )}
                                    </div>

                                    <div className={styles.info}>
                                        <Link
                                            href={`/admin/products/${product.documentId}`}
                                            className={styles.titleLink}
                                        >
                                            {product.title}
                                        </Link>
                                        <div className={styles.metaLine}>
                                            <span>{categoryName}</span>
                                            <span className={styles.viewStat}>
                                                <Eye size={13} aria-hidden="true" />
                                                {faNum.format(product.viewCount || 0)} بازدید
                                            </span>
                                        </div>
                                    </div>

                                    <div className={styles.badges}>
                                        <AdminBadge variant={isPublished ? 'success' : 'neutral'}>
                                            {isPublished ? 'منتشرشده' : 'پیش‌نویس'}
                                        </AdminBadge>
                                        <AdminBadge variant={isInStock ? 'success' : 'danger'}>
                                            {isInStock ? 'موجود' : 'ناموجود'}
                                        </AdminBadge>
                                    </div>

                                    <div className={styles.moveActions}>
                                        <button
                                            type="button"
                                            className={styles.moveBtn}
                                            onClick={() => handleMove(index, 0)}
                                            disabled={index === 0 || isSaving}
                                            aria-label={`انتقال ${product.title} به رتبه ۱`}
                                            title="انتقال به رتبه ۱"
                                        >
                                            <ChevronsUp size={16} aria-hidden="true" />
                                        </button>
                                        <button
                                            type="button"
                                            className={styles.moveBtn}
                                            onClick={() => handleMove(index, index - 1)}
                                            disabled={index === 0 || isSaving}
                                            aria-label={`انتقال ${product.title} به بالا`}
                                            title="بالا"
                                        >
                                            <ArrowUp size={16} aria-hidden="true" />
                                        </button>
                                        <button
                                            type="button"
                                            className={styles.moveBtn}
                                            onClick={() => handleMove(index, index + 1)}
                                            disabled={index === items.length - 1 || isSaving}
                                            aria-label={`انتقال ${product.title} به پایین`}
                                            title="پایین"
                                        >
                                            <ArrowDown size={16} aria-hidden="true" />
                                        </button>
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                )}
            </div>

            {toasts.length > 0 && (
                <div className={styles.toastStack} role="status" aria-live="polite">
                    {toasts.map((toast) => (
                        <div
                            key={toast.id}
                            className={`${styles.toast} ${toast.type === 'success' ? styles.toastSuccess : ''} ${toast.type === 'error' ? styles.toastError : ''}`}
                        >
                            {toast.type === 'success' && <CheckCircle2 size={16} aria-hidden="true" />}
                            {toast.type === 'error' && <XCircle size={16} aria-hidden="true" />}
                            {toast.type === 'info' && <Info size={16} aria-hidden="true" />}
                            <span>{toast.message}</span>
                        </div>
                    ))}
                </div>
            )}
        </>
    );
}
