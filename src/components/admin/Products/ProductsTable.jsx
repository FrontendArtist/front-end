'use client';

/**
 * @file src/components/admin/Products/ProductsTable.jsx
 * @description جدول مدیریت محصولات – Client Component
 *
 * ✅ ویژگی‌ها:
 *   - جستجوی لحظه‌ای روی title / slug
 *   - صفحه‌بندی (pagination) سمت کلاینت
 *   - تاگل فوری isAvailable با آپدیت optimistic
 *   - دیالوگ تأیید حذف
 *   - اعلان Toast برای هر عملیات
 */

import { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
    CheckCircle2,
    XCircle,
    Info,
    Package,
    Image as ImageIcon,
    Pencil,
    Trash2,
    MapPin,
    ChevronDown,
    Check,
    X,
} from 'lucide-react';
import styles from './Products.module.scss';
import AdminSearch from '../Shared/AdminSearch';
import { AdminTableContainer, AdminTable, AdminToolbar } from '../Shared/AdminTable';
import AdminBadge from '../Shared/AdminBadge';
import AdminButton from '../Shared/AdminButton';
import AdminLazyLoad from '../Shared/AdminLazyLoad';
import { useAdminLazyLoad } from '../Shared/useAdminLazyLoad';
import { fetchAdminProducts, toggleProductStatus, deleteProduct } from '@/lib/client/admin/productsClient';
import { STRAPI_API_URL } from '@/lib/api';

const STRAPI_URL = STRAPI_API_URL;

// ─────────────────────────────────────────────────────────────────────────────
// Toast helper
// ─────────────────────────────────────────────────────────────────────────────

function useToast() {
    const [toasts, setToasts] = useState([]);

    const addToast = useCallback((message, type = 'success') => {
        const id = Date.now();
        setToasts((prev) => [...prev, { id, message, type }]);
        setTimeout(() => {
            setToasts((prev) => prev.filter((t) => t.id !== id));
        }, 3500);
    }, []);

    return { toasts, addToast };
}

const TOAST_ICONS = {
    success: <CheckCircle2 size={16} aria-hidden="true" />,
    error: <XCircle size={16} aria-hidden="true" />,
    info: <Info size={16} aria-hidden="true" />,
};

// ─────────────────────────────────────────────────────────────────────────────
// ProductsTable
// ─────────────────────────────────────────────────────────────────────────────

export default function ProductsTable({ initialProducts = [], initialMeta = null, origins = [] }) {
    const router = useRouter();
    const { toasts, addToast } = useToast();

    const [activeOrigin, setActiveOrigin] = useState('');
    const [isOriginMenuOpen, setIsOriginMenuOpen] = useState(false);
    const [isOriginLoading, setIsOriginLoading] = useState(false);
    const originDropdownRef = useRef(null);
    const originAbortRef = useRef(null);

    const fetchMoreProducts = useCallback(
        ({ start, limit }) => fetchAdminProducts({ start, limit, origin: activeOrigin }),
        [activeOrigin]
    );

    // ── Lazy Loading State ───────────────────────────────────────────────────
    const {
        items: products,
        setItems: setProducts,
        total: totalProducts,
        setTotal,
        hasMore,
        setHasMore,
        isLoading: isLoadingMore,
        loadError,
        loadMore: loadMoreProducts,
        sentinelRef,
    } = useAdminLazyLoad({
        initialItems: initialProducts,
        initialMeta,
        fetchFn: fetchMoreProducts,
        chunkSize: 20,
        idKey: 'documentId',
    });

    const [searchQuery, setSearchQuery] = useState('');
    const [loadingToggle, setLoadingToggle] = useState({}); // { [documentId]: boolean }
    const [deleteTarget, setDeleteTarget] = useState(null); // product to confirm delete
    const [deleteLoading, setDeleteLoading] = useState(false);

    // بستن منوی منطقه با کلیک بیرون یا Escape
    useEffect(() => {
        if (!isOriginMenuOpen) return;
        const handleOutsideClick = (event) => {
            if (originDropdownRef.current && !originDropdownRef.current.contains(event.target)) {
                setIsOriginMenuOpen(false);
            }
        };
        const handleKeyDown = (event) => {
            if (event.key === 'Escape') {
                setIsOriginMenuOpen(false);
            }
        };
        document.addEventListener('mousedown', handleOutsideClick);
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('mousedown', handleOutsideClick);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [isOriginMenuOpen]);

    useEffect(() => {
        return () => {
            originAbortRef.current?.abort();
        };
    }, []);

    const showOriginFilter = Array.isArray(origins) && origins.length > 0;
    const activeOriginLabel = useMemo(() => {
        if (!activeOrigin) return 'همه مناطق';
        const match = origins.find((o) => o.originId === activeOrigin);
        return match?.displayName || activeOrigin;
    }, [origins, activeOrigin]);

    const handleSelectOrigin = useCallback(async (nextOrigin) => {
        setIsOriginMenuOpen(false);
        if (nextOrigin === activeOrigin) return;

        originAbortRef.current?.abort();
        const controller = new AbortController();
        originAbortRef.current = controller;

        setActiveOrigin(nextOrigin);
        setIsOriginLoading(true);

        try {
            const res = await fetchAdminProducts(
                { page: 1, pageSize: 50, origin: nextOrigin },
                { signal: controller.signal }
            );
            if (controller.signal.aborted) return;

            const nextProducts = res?.products || res?.items || [];
            const pagination = res?.meta?.pagination;
            const nextTotal = typeof pagination?.total === 'number' ? pagination.total : nextProducts.length;

            setProducts(nextProducts);
            setTotal(nextTotal);
            setHasMore(nextProducts.length < nextTotal);
        } catch (err) {
            if (controller.signal.aborted || err?.name === 'AbortError') return;
            addToast('خطا در فیلتر محصولات بر اساس منطقه ارسال', 'error');
        } finally {
            if (!controller.signal.aborted) {
                setIsOriginLoading(false);
            }
        }
    }, [activeOrigin, setProducts, setTotal, setHasMore, addToast]);

    // ── Filtered products ────────────────────────────────────────────────────
    const filtered = useMemo(() => {
        if (!searchQuery.trim()) return products;
        const q = searchQuery.toLowerCase();
        return products.filter(
            (p) =>
                p.title?.toLowerCase().includes(q) ||
                p.slug?.toLowerCase().includes(q)
        );
    }, [products, searchQuery]);

    // ── Toggle isAvailable ───────────────────────────────────────────────────
    async function handleToggle(product) {
        const docId = product.documentId;
        if (loadingToggle[docId]) return;

        const nextVal = !product.isAvailable;

        // Optimistic update
        setProducts((prev) =>
            prev.map((p) =>
                p.documentId === docId ? { ...p, isAvailable: nextVal } : p
            )
        );
        setLoadingToggle((prev) => ({ ...prev, [docId]: true }));

        try {
            await toggleProductStatus(docId, nextVal);

            addToast(
                nextVal ? `«${product.title}» در دسترس شد` : `«${product.title}» غیر فعال شد`,
                'success'
            );
        } catch {
            // Revert optimistic update
            setProducts((prev) =>
                prev.map((p) =>
                    p.documentId === docId ? { ...p, isAvailable: !nextVal } : p
                )
            );
            addToast('خطا در بروزرسانی وضعیت محصول', 'error');
        } finally {
            setLoadingToggle((prev) => ({ ...prev, [docId]: false }));
        }
    }

    // ── Delete ───────────────────────────────────────────────────────────────
    async function handleDelete() {
        if (!deleteTarget) return;
        setDeleteLoading(true);

        try {
            await deleteProduct(deleteTarget.documentId);

            setProducts((prev) =>
                prev.filter((p) => p.documentId !== deleteTarget.documentId)
            );
            setTotal((prev) => Math.max(0, (prev || 0) - 1));
            addToast(`محصول «${deleteTarget.title}» حذف شد`, 'success');
            setDeleteTarget(null);
        } catch {
            addToast('خطا در حذف محصول', 'error');
        } finally {
            setDeleteLoading(false);
        }
    }

    const headers = ['تصویر', 'نام محصول', 'قیمت (تومان)', 'موجودی', 'وضعیت', 'در دسترس', 'عملیات'];

    return (
        <>
            {/* ─── Products Table Container ──────────────────────────────── */}
            <AdminTableContainer className={styles.responsiveSection}>
                {/* ── Toolbar ───────────────────────────────────────────── */}
                <AdminToolbar className={styles.responsiveToolbar}>
                    <span className={styles.toolbar__count}>
                        {isOriginLoading
                            ? 'در حال بارگذاری...'
                            : `نمایش ${new Intl.NumberFormat('fa-IR').format(filtered.length)} از ${new Intl.NumberFormat('fa-IR').format(totalProducts || filtered.length)} محصول`}
                    </span>
                    <div className={styles.toolbarControls}>
                        {showOriginFilter && (
                            <div className={styles.originDropdown} ref={originDropdownRef}>
                                <div
                                    className={`${styles.originGroup} ${activeOrigin ? styles.originGroupActive : ''} ${isOriginMenuOpen ? styles.originGroupOpen : ''}`}
                                >
                                    <button
                                        type="button"
                                        className={styles.originTrigger}
                                        onClick={() => setIsOriginMenuOpen((prev) => !prev)}
                                        disabled={isOriginLoading}
                                        aria-haspopup="listbox"
                                        aria-expanded={isOriginMenuOpen}
                                        aria-label="فیلتر بر اساس منطقه ارسال"
                                    >
                                        <span className={styles.originTriggerInner}>
                                            <MapPin size={15} className={styles.originIcon} aria-hidden="true" />
                                            <span className={styles.originPrefix}>منطقه ارسال:</span>
                                            <span className={styles.originValue}>{activeOriginLabel}</span>
                                        </span>
                                        <ChevronDown
                                            size={15}
                                            className={`${styles.originChevron} ${isOriginMenuOpen ? styles.originChevronOpen : ''}`}
                                            aria-hidden="true"
                                        />
                                    </button>
                                    {activeOrigin && (
                                        <button
                                            type="button"
                                            className={styles.originClearBtn}
                                            onClick={() => handleSelectOrigin('')}
                                            disabled={isOriginLoading}
                                            aria-label="حذف فیلتر منطقه"
                                            title="حذف فیلتر منطقه"
                                        >
                                            <X size={14} aria-hidden="true" />
                                        </button>
                                    )}
                                </div>

                                {isOriginMenuOpen && (
                                    <ul
                                        className={styles.originMenu}
                                        role="listbox"
                                        aria-label="انتخاب منطقه مبدأ ارسال"
                                    >
                                        <li role="option" aria-selected={!activeOrigin}>
                                            <button
                                                type="button"
                                                className={`${styles.originOption} ${!activeOrigin ? styles.originOptionActive : ''}`}
                                                onClick={() => handleSelectOrigin('')}
                                            >
                                                <span>همه مناطق</span>
                                                {!activeOrigin && <Check size={14} className={styles.originCheck} aria-hidden="true" />}
                                            </button>
                                        </li>
                                        {origins.map((origin) => {
                                            const isSelected = activeOrigin === origin.originId;
                                            return (
                                                <li key={origin.originId || origin.documentId} role="option" aria-selected={isSelected}>
                                                    <button
                                                        type="button"
                                                        className={`${styles.originOption} ${isSelected ? styles.originOptionActive : ''}`}
                                                        onClick={() => handleSelectOrigin(origin.originId)}
                                                    >
                                                        <span>{origin.displayName}</span>
                                                        {isSelected && <Check size={14} className={styles.originCheck} aria-hidden="true" />}
                                                    </button>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                )}
                            </div>
                        )}
                        <AdminSearch
                            placeholder="جستجو (نام، اسلاگ)..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                        />
                    </div>
                </AdminToolbar>

                {/* ── Table ─────────────────────────────────────────────── */}
                {filtered.length === 0 ? (
                    <div className={styles.emptyState}>
                        <Package size={32} className={styles.emptyIcon} aria-hidden="true" />
                        <p>
                            {isOriginLoading
                                ? 'در حال دریافت محصولات...'
                                : activeOrigin
                                    ? 'برای منطقه انتخاب‌شده محصولی یافت نشد.'
                                    : 'محصولی یافت نشد.'}
                        </p>
                        {activeOrigin && !isOriginLoading && (
                            <AdminButton variant="default" onClick={() => handleSelectOrigin('')}>
                                حذف فیلتر منطقه
                            </AdminButton>
                        )}
                    </div>
                ) : (
                    <div className={styles.tableScrollWrap}>
                    <AdminTable headers={headers} className={styles.responsiveTable}>
                        {filtered.map((product) => {
                            const imgUrl = product.images?.[0]?.url
                                ? (product.images[0].url.startsWith('http') ? product.images[0].url : `${STRAPI_URL}${product.images[0].url}`)
                                : null;
                            const isPublished = !!product.publishedAt;

                            return (
                                <tr key={product.documentId}>
                                    {/* تصویر */}
                                    <td data-label="تصویر">
                                        {imgUrl ? (
                                            <img
                                                src={imgUrl}
                                                alt={product.title}
                                                className={styles.thumbnail}
                                            />
                                        ) : (
                                            <div className={styles.thumbnailPlaceholder}>
                                                <ImageIcon size={20} aria-hidden="true" />
                                            </div>
                                        )}
                                    </td>

                                    {/* نام */}
                                    <td className={styles.mobileFullCell}>
                                        <div className={styles.productTitleRow}>
                                            <span>{product.title}</span>
                                            {product.hasVariants && Array.isArray(product.variants) && product.variants.length > 0 && (
                                                <span className={styles.variantCountBadge}>
                                                    {new Intl.NumberFormat('fa-IR').format(product.variants.length)} تنوع
                                                </span>
                                            )}
                                        </div>
                                        <div className={styles.productMetaRow}>
                                            {product.shippingOrigin?.displayName && (
                                                <span className={styles.originTag}>
                                                    <MapPin size={11} aria-hidden="true" />
                                                    {product.shippingOrigin.displayName}
                                                </span>
                                            )}
                                            <span style={{ fontSize: 'var(--font-xs)', opacity: 0.55, direction: 'ltr', textAlign: 'right' }}>
                                                {product.slug}
                                            </span>
                                        </div>
                                    </td>

                                    {/* قیمت */}
                                    <td data-label="قیمت (تومان)" className={styles.priceCell}>
                                        {product.price != null ? (
                                            product.discountPercent > 0 ? (
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', alignItems: "end" }}>
                                                    <del style={{ fontSize: 'var(--font-xs)', opacity: 0.5 }}>
                                                        {new Intl.NumberFormat('fa-IR').format(product.price)}
                                                    </del>
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                                                        <strong style={{ color: 'var(--admin-accent)' }}>
                                                            {new Intl.NumberFormat('fa-IR').format(Math.round(product.price * (1 - product.discountPercent / 100)))}
                                                        </strong>
                                                        <span style={{ fontSize: 'var(--font-xs)', background: 'var(--color-error)', color: 'var(--color-white)', padding: '1px 4px', borderRadius: '4px' }}>
                                                            ٪{product.discountPercent}
                                                        </span>
                                                    </div>
                                                </div>
                                            ) : (
                                                new Intl.NumberFormat('fa-IR').format(product.price)
                                            )
                                        ) : '—'}
                                    </td>

                                    {/* موجودی */}
                                    <td data-label="موجودی" className={styles.stockCell}>
                                        {product.stock ?? '—'}
                                    </td>

                                    {/* وضعیت انتشار */}
                                    <td data-label="وضعیت">
                                        <AdminBadge
                                            status={isPublished ? 'منتشر شده' : 'پیش‌نویس'}
                                            variant={isPublished ? 'success' : 'default'}
                                        />
                                    </td>

                                    {/* تاگل isAvailable */}
                                    <td data-label="در دسترس" className={styles.mobileFullRow}>
                                        <label className={styles.toggleLabel} title="تغییر دسترس‌پذیری">
                                            <input
                                                type="checkbox"
                                                className={styles.toggleInput}
                                                checked={!!product.isAvailable}
                                                disabled={!!loadingToggle[product.documentId]}
                                                onChange={() => handleToggle(product)}
                                                aria-label={`تاگل دسترس‌پذیری ${product.title}`}
                                            />
                                            <span className={styles.toggleTrack} />
                                        </label>
                                    </td>

                                    {/* عملیات */}
                                    <td className={styles.mobileActionsCell}>
                                        <div className={styles.actions}>
                                            <AdminButton
                                                href={`/admin/products/${product.documentId}`}
                                                variant="edit"
                                                icon={Pencil}
                                                title="ویرایش محصول"
                                            >
                                                ویرایش
                                            </AdminButton>
                                            <AdminButton
                                                variant="delete"
                                                icon={Trash2}
                                                onClick={() => setDeleteTarget(product)}
                                                title="حذف محصول"
                                            >
                                                حذف
                                            </AdminButton>
                                        </div>
                                    </td>
                                </tr>
                            );
                        })}
                    </AdminTable>
                    </div>
                )}

                {/* ── Lazy Load Sentinel & Load More Button ───────────────── */}
                <AdminLazyLoad
                    sentinelRef={sentinelRef}
                    hasMore={hasMore}
                    isLoading={isLoadingMore}
                    error={loadError}
                    onLoadMore={loadMoreProducts}
                    currentCount={products.length}
                    totalCount={totalProducts}
                    itemLabel="محصول"
                />
            </AdminTableContainer>

            {/* ─── Delete Confirmation Dialog ────────────────────────────── */}
            {deleteTarget && (
                <div className={styles.confirmOverlay} onClick={() => !deleteLoading && setDeleteTarget(null)}>
                    <div className={styles.confirmBox} onClick={(e) => e.stopPropagation()}>
                        <h3>حذف محصول</h3>
                        <p>
                            آیا از حذف <strong>«{deleteTarget.title}»</strong> اطمینان دارید؟
                            این عمل غیرقابل بازگشت است.
                        </p>
                        <div className={styles.confirmBox__buttons}>
                            <AdminButton
                                variant="default"
                                onClick={() => setDeleteTarget(null)}
                                disabled={deleteLoading}
                            >
                                انصراف
                            </AdminButton>
                            <AdminButton
                                variant="delete"
                                onClick={handleDelete}
                                disabled={deleteLoading}
                            >
                                {deleteLoading ? 'در حال حذف...' : 'بله، حذف کن'}
                            </AdminButton>
                        </div>
                    </div>
                </div>
            )}

            {/* ─── Toast Notifications ──────────────────────────────────── */}
            <div className={styles.toastContainer} aria-live="polite">
                {toasts.map((t) => (
                    <div
                        key={t.id}
                        className={`${styles.toast} ${styles[`toast--${t.type}`]}`}
                        role="alert"
                    >
                        <span className={styles.toastIcon}>{TOAST_ICONS[t.type]}</span>
                        {t.message}
                    </div>
                ))}
            </div>
        </>
    );
}
