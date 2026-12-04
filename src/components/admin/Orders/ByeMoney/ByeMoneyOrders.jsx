'use client';

/**
 * @file src/components/admin/Orders/ByeMoney/ByeMoneyOrders.jsx
 * @description صفحهٔ «مدیریت سفارش‌ها» (سفارش‌های سامانه مالی با ظاهر کلاسیک OrdersTable + OrderDrawer کناری)
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
    ChevronLeft, ChevronDown, Folder, CreditCard, ArrowLeft, CheckCircle2,
    AlertTriangle, Info, RotateCcw, History,
} from 'lucide-react';
import { usePermissions } from '@/context/PermissionsContext';
import { ADMIN_PERMISSIONS } from '@/config/adminPermissions';
import { getFinancialStatusConfig } from '@/lib/admin/orderTracking';
import {
    getRowShippingBadge, getCarrierReturnBadge, getCarrierAlertBadge,
    getClosedParcelRefundRowBadge, RESTOCK_BADGE_TOOLTIP, shortOrderNumber,
    faNumber, splitDateTime,
} from '@/lib/admin/orderDisplay';
import { addListedRefund } from '@/lib/closedParcelRefund';
import pageStyles from '@/app/admin/orders/orders.module.scss';
import styles from '../OrdersTable.module.scss';
import extraStyles from './ByeMoneyOrders.module.scss';
import { AdminTableContainer, AdminToolbar, AdminTable } from '../../Shared/AdminTable';
import AdminSearch from '../../Shared/AdminSearch';
import AdminButton from '../../Shared/AdminButton';
import AdminBadge from '../../Shared/AdminBadge';
import AdminLazyLoad from '../../Shared/AdminLazyLoad';
import { useAdminToast, AdminToastViewport } from '../../Shared/AdminToast';
import OrderDrawer from '../OrderDrawer/OrderDrawer';
import ByeMoneySettlementModal from './ByeMoneySettlementModal';
import ByeMoneySettlementArchiveModal from './ByeMoneySettlementArchiveModal';

const PAGE_SIZE = 20;
const DEFAULT_TAB = 'action';
const TZ = 'Asia/Tehran';

const TABS = [
    { key: 'action', label: 'نیاز به اقدام' },
    { key: 'all', label: 'همه' },
    { key: 'paid', label: 'پرداخت‌شده' },
    { key: 'pending', label: 'در انتظار' },
    { key: 'canceled', label: 'ناموفق' },
];

function readParams(sp) {
    const tab = sp.get('tab');
    return {
        tab: TABS.some((t) => t.key === tab) ? tab : DEFAULT_TAB,
        q: (sp.get('q') || '').trim(),
        view: sp.get('view') === 'restock' ? 'restock' : null,
        order: sp.get('order') || null,
    };
}

/** تغییر query string بدون رندر دوبارهٔ سرور؛ مقادیر پیش‌فرض از آدرس حذف می‌شوند */
function writeParams(patch, { replace = false } = {}) {
    const params = new URLSearchParams(window.location.search);
    Object.entries(patch).forEach(([k, v]) => {
        if (v === null || v === undefined || v === '' || (k === 'tab' && v === DEFAULT_TAB)) params.delete(k);
        else params.set(k, v);
    });
    const qs = params.toString();
    const url = `${window.location.pathname}${qs ? `?${qs}` : ''}`;
    window.history[replace ? 'replaceState' : 'pushState'](null, '', url);
}

async function fetchOrders({ tab, q, view, start = 0, counts = false }) {
    const params = new URLSearchParams({ tab, start: String(start), limit: String(PAGE_SIZE) });
    if (q) params.set('q', q);
    if (view) params.set('view', view);
    if (counts) params.set('counts', '1');
    const res = await fetch(`/api/admin/byemoney-orders?${params.toString()}`);
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || 'خطا در دریافت سفارش‌ها');
    return json;
}

async function fetchJson(url) {
    const res = await fetch(url);
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'دریافت اطلاعات ناموفق بود.');
    }
    return json.data;
}

function formatFullDate(utc) {
    if (!utc) return '—';
    try {
        return new Intl.DateTimeFormat('fa-IR', {
            timeZone: TZ,
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
        }).format(new Date(utc));
    } catch {
        return String(utc);
    }
}

// ── اجزای کوچک ────────────────────────────────────────────────────────────

function Amount({ order }) {
    const total = Number(order.totalPrice || 0);
    const refunded = Number(order.refundedAmountInNoor) || 0;
    if (order.totalPrice === null || order.totalPrice === undefined) return <span>—</span>;
    if (refunded <= 0) {
        return <span>{faNumber(total)} <small>نور</small></span>;
    }
    return (
        <span className={extraStyles.amountStack} title="مبلغ پرداخت‌شده منهای برگشتی لغو کالا">
            <span data-testid="order-net-amount">{faNumber(Math.max(0, total - refunded))} <small>نور</small></span>
            <span className={extraStyles.amountRefund} data-testid="order-refunded-amount">
                <s>{faNumber(total)}</s> · برگشتی {faNumber(refunded)}
            </span>
        </span>
    );
}

function DateCell({ value }) {
    const dt = splitDateTime(value);
    if (!dt) return <span>—</span>;
    return (
        <span className={extraStyles.dateCell}>
            <span>{dt.date}</span>
            <span className={extraStyles.dateCell__time}>{dt.time}</span>
        </span>
    );
}

// ── کامپوننت اصلی ─────────────────────────────────────────────────────────

/**
 * @param {{ initialData: object, initialKey: string }} props
 */
export default function ByeMoneyOrders({ initialData, initialKey }) {
    const searchParams = useSearchParams();
    const { tab, q, view, order: openOrderId } = readParams(searchParams);
    const filterKey = `${tab}|${q}|${view || ''}`;

    const { hasPermission } = usePermissions();
    const canCreateManual = hasPermission(ADMIN_PERMISSIONS.COURSES_MANAGE);
    const canViewSettlements = hasPermission(ADMIN_PERMISSIONS.PURCHASES_VIEW);
    const canSettle = hasPermission(ADMIN_PERMISSIONS.PURCHASES_SETTLE);
    const { toasts, toast, dismiss } = useAdminToast();

    // ── وضعیت لیست سفارش‌های بای‌مانی ────────────────────────────────────
    const [data, setData] = useState(initialData);
    const [counts, setCounts] = useState(initialData.counts || null);
    const [loading, setLoading] = useState(false);
    const [loadingMore, setLoadingMore] = useState(false);
    const [loadMoreError, setLoadMoreError] = useState(null);
    const [error, setError] = useState(null);
    const [searchInput, setSearchInput] = useState(q);
    const [clearedRestock, setClearedRestock] = useState(() => new Set());

    // ── وضعیت پنل تسویه و آرشیو (کلاسیک settlementPanel) ──────────────────
    const [isSettlementPanelOpen, setIsSettlementPanelOpen] = useState(false);
    const [periodMode, setPeriodMode] = useState('all'); // 'all' | 'current'
    const [activePeriod, setActivePeriod] = useState(null);
    const [settlementPreview, setSettlementPreview] = useState(null);
    const [periodsTotalCount, setPeriodsTotalCount] = useState(0);
    const [isSettlementModalOpen, setIsSettlementModalOpen] = useState(false);
    const [isArchiveModalOpen, setIsArchiveModalOpen] = useState(false);
    const [settlementAlert, setSettlementAlert] = useState(null); // { type: 'success' | 'error', text: string }

    const [periodOrdersState, setPeriodOrdersState] = useState({
        items: [],
        page: 1,
        totalCount: 0,
        loading: false,
        loadingMore: false,
        error: null,
    });

    const loadedKey = useRef(initialKey);
    const lastQ = useRef(q);
    const lastCommittedQ = useRef(q);
    const debounceTimer = useRef(null);
    const drawerDirty = useRef(false);
    const openedByPush = useRef(false);
    const sentinelRef = useRef(null);
    const selectedRowRef = useRef(null);
    const [drawerOrderOverride, setDrawerOrderOverride] = useState(null);

    // ── دریافت خلاصه تسویه فقط در صورت داشتن مجوز Purchases.View ─────────
    const refreshSettlementSummary = useCallback(async () => {
        if (!canViewSettlements) return null;
        try {
            const [prev, periods] = await Promise.all([
                fetchJson(`/api/admin/order-settlements/preview?page=1&pageSize=${PAGE_SIZE}`),
                fetchJson('/api/admin/order-settlements?page=1&pageSize=1').catch(() => null),
            ]);
            setSettlementPreview(prev);
            if (periods && typeof periods.totalCount === 'number') {
                setPeriodsTotalCount(periods.totalCount);
            }
            return prev;
        } catch {
            return null;
        }
    }, [canViewSettlements]);

    useEffect(() => {
        if (canViewSettlements) {
            refreshSettlementSummary();
        }
    }, [canViewSettlements, refreshSettlementSummary]);

    // ── واکشی سفارش‌های دوره جاری یا دوره آرشیوشده ──────────────────────
    const loadPeriodOrders = useCallback(async ({ period, mode, page = 1, append = false }) => {
        setPeriodOrdersState((prev) => ({
            ...prev,
            loading: !append,
            loadingMore: append,
            error: null,
        }));
        try {
            if (period) {
                const res = await fetchJson(
                    `/api/admin/order-settlements/${encodeURIComponent(period.periodId)}/orders?page=${page}&pageSize=${PAGE_SIZE}`
                );
                setPeriodOrdersState((prev) => ({
                    items: append ? [...prev.items, ...(res.items || [])] : (res.items || []),
                    page,
                    totalCount: res.totalCount ?? (res.items || []).length,
                    loading: false,
                    loadingMore: false,
                    error: null,
                }));
            } else if (mode === 'current') {
                const res = await fetchJson(
                    `/api/admin/order-settlements/preview?page=${page}&pageSize=${PAGE_SIZE}`
                );
                if (page === 1) setSettlementPreview(res);
                const list = res?.orders || {};
                setPeriodOrdersState((prev) => ({
                    items: append ? [...prev.items, ...(list.items || [])] : (list.items || []),
                    page,
                    totalCount: list.totalCount ?? res?.orderCount ?? (list.items || []).length,
                    loading: false,
                    loadingMore: false,
                    error: null,
                }));
            }
        } catch (err) {
            setPeriodOrdersState((prev) => ({
                ...prev,
                loading: false,
                loadingMore: false,
                error: err.message || 'خطا در دریافت سفارش‌های دوره',
            }));
        }
    }, []);

    const isSettlementListMode = Boolean(activePeriod) || periodMode === 'current';

    // ── همگام‌سازی جستجو و آدرس ──────────────────────────────────────────
    useEffect(() => {
        if (q !== lastCommittedQ.current) {
            lastCommittedQ.current = q;
            setSearchInput(q);
        }
    }, [q]);

    useEffect(() => {
        const trimmed = searchInput.trim();
        if (trimmed === q) return undefined;
        const timer = setTimeout(() => {
            lastCommittedQ.current = trimmed;
            writeParams({ q: trimmed || null, order: null }, { replace: true });
        }, 400);
        debounceTimer.current = timer;
        return () => clearTimeout(timer);
    }, [searchInput, q]);

    const reload = useCallback(async ({ silent = false, withCounts = true } = {}) => {
        if (!silent) setLoading(true);
        setError(null);
        setLoadMoreError(null);
        try {
            const json = await fetchOrders({ tab, q, view, counts: withCounts });
            setData(json);
            if (json.counts) setCounts(json.counts);
            loadedKey.current = filterKey;
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }, [tab, q, view, filterKey]);

    useEffect(() => {
        if (loadedKey.current === filterKey) return;
        const withCounts = lastQ.current !== q;
        lastQ.current = q;
        reload({ withCounts });
    }, [filterKey, q, reload]);

    const loadMore = useCallback(async () => {
        if (isSettlementListMode) {
            const hasMorePeriod = periodOrdersState.items.length < periodOrdersState.totalCount;
            if (periodOrdersState.loadingMore || periodOrdersState.loading || !hasMorePeriod) return;
            await loadPeriodOrders({
                period: activePeriod,
                mode: periodMode,
                page: periodOrdersState.page + 1,
                append: true,
            });
            return;
        }

        if (loadingMore || loading || !data.hasMore) return;
        setLoadingMore(true);
        setLoadMoreError(null);
        try {
            const json = await fetchOrders({ tab, q, view, start: data.orders.length });
            setData((prev) => {
                const ids = new Set(prev.orders.map((o) => o.orderId));
                return { ...json, orders: [...prev.orders, ...json.orders.filter((o) => !ids.has(o.orderId))] };
            });
        } catch (err) {
            setLoadMoreError(err.message);
            toast(err.message, 'error');
        } finally {
            setLoadingMore(false);
        }
    }, [
        isSettlementListMode, periodOrdersState, activePeriod, periodMode, loadPeriodOrders,
        loadingMore, loading, data, tab, q, view, toast,
    ]);

    const activeHasMore = isSettlementListMode
        ? periodOrdersState.items.length < periodOrdersState.totalCount
        : Boolean(data.hasMore);

    useEffect(() => {
        const el = sentinelRef.current;
        if (!el || !activeHasMore) return undefined;
        const observer = new IntersectionObserver((entries) => {
            if (entries[0].isIntersecting) loadMore();
        }, { rootMargin: '250px' });
        observer.observe(el);
        return () => observer.disconnect();
    }, [activeHasMore, loadMore]);

    // ── موجودی برنگشته ────────────────────────────────────────────────────
    const restockSet = useMemo(
        () => new Set((data.restockIds || []).map((id) => String(id).toLowerCase()).filter((id) => !clearedRestock.has(id))),
        [data.restockIds, clearedRestock]
    );
    const isRestock = (orderId) => restockSet.has(String(orderId).toLowerCase());

    // ── کشو ───────────────────────────────────────────────────────────────
    const openRow = useMemo(() => {
        if (drawerOrderOverride) return drawerOrderOverride;
        if (!openOrderId) return null;
        return data.orders.find((o) => o.orderId === openOrderId) || { orderId: openOrderId };
    }, [drawerOrderOverride, openOrderId, data.orders]);

    const openDrawer = (row) => {
        if (isSettlementListMode) {
            setDrawerOrderOverride({
                orderId: row.orderId,
                buyerName: row.buyerName,
                buyerPhone: row.buyerPhone,
            });
            return;
        }
        setDrawerOrderOverride(null);
        openedByPush.current = true;
        writeParams({ order: row.orderId });
    };

    const closeDrawer = useCallback(() => {
        if (drawerOrderOverride) {
            setDrawerOrderOverride(null);
            if (drawerDirty.current) {
                drawerDirty.current = false;
                loadPeriodOrders({ period: activePeriod, mode: periodMode, page: 1, append: false });
            }
            requestAnimationFrame(() => selectedRowRef.current?.focus());
            return;
        }

        if (openedByPush.current) {
            openedByPush.current = false;
            window.history.back();
        } else {
            writeParams({ order: null }, { replace: true });
        }
        if (drawerDirty.current) {
            drawerDirty.current = false;
            reload({ silent: true });
            if (canViewSettlements) refreshSettlementSummary();
        }
        requestAnimationFrame(() => selectedRowRef.current?.focus());
    }, [drawerOrderOverride, activePeriod, periodMode, loadPeriodOrders, reload, canViewSettlements, refreshSettlementSummary]);

    const shareUrl = openOrderId && !drawerOrderOverride && typeof window !== 'undefined'
        ? `${window.location.origin}/admin/orders?order=${encodeURIComponent(openOrderId)}`
        : undefined;

    // ── فرمان‌های فیلتر و تسویه ───────────────────────────────────────────
    const setTab = (key) => writeParams({ tab: key, view: null, order: null });
    const submitSearch = () => {
        if (debounceTimer.current) clearTimeout(debounceTimer.current);
        const nextQ = searchInput.trim();
        lastCommittedQ.current = nextQ;
        writeParams({ q: nextQ || null, order: null });
    };
    const clearSearch = () => {
        if (debounceTimer.current) clearTimeout(debounceTimer.current);
        lastCommittedQ.current = '';
        setSearchInput('');
        writeParams({ q: null, order: null });
    };
    const showRestock = () => writeParams({ view: 'restock', order: null });
    const clearView = () => writeParams({ view: null, order: null });

    const switchToPeriodMode = (mode) => {
        setActivePeriod(null);
        setPeriodMode(mode);
        if (mode === 'current') {
            loadPeriodOrders({ period: null, mode: 'current', page: 1, append: false });
        }
    };

    const handleSelectArchivePeriod = (period) => {
        setActivePeriod(period);
        setPeriodMode('all');
        loadPeriodOrders({ period, mode: 'all', page: 1, append: false });
    };

    const handleExitArchivePeriod = () => {
        setActivePeriod(null);
        setPeriodMode('all');
    };

    const handleSettlementSuccess = async (closedPeriod) => {
        setSettlementAlert({
            type: 'success',
            text: `دوره تسویه با موفقیت بسته شد و ${faNumber(closedPeriod?.orderCount ?? 0)} سفارش به ارزش ${faNumber(closedPeriod?.totalNetAmountInNoor ?? 0)} نور در آرشیو ثبت شد.`,
        });
        await refreshSettlementSummary();
        if (periodMode === 'current') {
            await loadPeriodOrders({ period: null, mode: 'current', page: 1, append: false });
        }
    };

    const handleSettlementConflict = async (msg) => {
        setSettlementAlert({ type: 'error', text: msg });
        await refreshSettlementSummary();
        if (periodMode === 'current') {
            await loadPeriodOrders({ period: null, mode: 'current', page: 1, append: false });
        }
    };

    const restockCount = restockSet.size;
    const rows = data.orders || [];
    const totalBadgeCount = counts?.all ?? data.total ?? rows.length;
    const activeRows = isSettlementListMode ? periodOrdersState.items : rows;
    const activeLoading = isSettlementListMode ? periodOrdersState.loading : loading;
    const activeError = isSettlementListMode ? periodOrdersState.error : error;
    const activeLoadingMore = isSettlementListMode ? periodOrdersState.loadingMore : loadingMore;
    const activeLoadError = isSettlementListMode ? periodOrdersState.error : loadMoreError;
    const activeTotalCount = isSettlementListMode ? periodOrdersState.totalCount : data.total;

    const headers = ['شماره', 'خریدار', 'وضعیت', 'مبلغ', 'تاریخ', ''];

    return (
        <div className={pageStyles.page}>
            {/* ── سرصفحه قدیمی مدیریت سفارش‌ها ────────────────────────── */}
            <header className={pageStyles.page__header}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                    <h1 className={pageStyles.page__title}>مدیریت سفارش‌ها</h1>
                    {totalBadgeCount > 0 && (
                        <span className={pageStyles.page__count}>
                            {faNumber(totalBadgeCount)} سفارش
                        </span>
                    )}
                </div>

                {canCreateManual && (
                    <Link
                        href="/admin/orders/new"
                        style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.4rem',
                            padding: '0.6rem 1.25rem',
                            borderRadius: '8px',
                            background: 'var(--color-title-hover)',
                            color: 'var(--color-bg-primary)',
                            fontWeight: 'var(--font-weight-bold)',
                            fontSize: 'var(--font-sm)',
                            textDecoration: 'none',
                            transition: 'opacity 0.2s',
                        }}
                    >
                        ➕ ثبت دستی
                    </Link>
                )}
            </header>

            <AdminTableContainer>
                {/* ── پیام موفقیت / تعارض تسویه ────────────────────────── */}
                {settlementAlert && (
                    <div
                        className={`${styles.settlementSuccessAlert} ${settlementAlert.type === 'error' ? extraStyles.alertError : ''}`}
                        role="status"
                    >
                        <div className={styles.settlementSuccessAlert__content}>
                            {settlementAlert.type === 'error' ? <AlertTriangle size={20} /> : <CheckCircle2 size={20} />}
                            <span>{settlementAlert.text}</span>
                        </div>
                        <button
                            type="button"
                            className={styles.settlementSuccessAlert__close}
                            onClick={() => setSettlementAlert(null)}
                            aria-label="بستن پیام"
                        >
                            ×
                        </button>
                    </div>
                )}

                {/* ── هشدارهای بای‌مانی و موجودی برنگشته ─────────────────── */}
                {data.forbidden && (
                    <div className={styles.byemoneyWarningAlert} role="status">
                        <span>⚠️ مجوز مشاهدهٔ سفارش‌های سامانه مالی (Purchases.View) را ندارید.</span>
                    </div>
                )}
                {data.warning && !data.forbidden && (
                    <div className={styles.byemoneyWarningAlert} role="status">
                        <span>⚠️ ارتباط با سامانه مالی کامل نبود؛ ممکن است بعضی سفارش‌ها نیامده باشند.</span>
                        <button type="button" className={extraStyles.alertActionBtn} onClick={() => reload()}>
                            تلاش دوباره
                        </button>
                    </div>
                )}
                {restockCount > 0 && view !== 'restock' && !isSettlementListMode && (
                    <div className={styles.byemoneyWarningAlert} role="status">
                        <span>⚠️ {faNumber(restockCount)} سفارش لغوشده موجودی‌اش به انبار برنگشته است.</span>
                        <button type="button" className={extraStyles.alertActionBtn} onClick={showRestock}>
                            نمایش <ChevronLeft size={14} aria-hidden="true" />
                        </button>
                    </div>
                )}
                {data.restockError && (
                    <div className={styles.byemoneyWarningAlert} role="status">
                        <span>ℹ️ وضعیت برگشت موجودی لغوها نامشخص است.</span>
                    </div>
                )}

                {/* ── بنر آرشیو دوره یا پنل باز/بسته‌شونده تسویه ─────────── */}
                {activePeriod ? (
                    <div className={styles.settlementBannerArchive}>
                        <div className={styles.settlementBannerArchive__info}>
                            <span style={{ fontSize: '1.4rem' }}>📁</span>
                            <div>
                                <strong>در حال مشاهده پوشه آرشیو: {activePeriod.title || 'دورهٔ بدون عنوان'}</strong>
                                <p>
                                    تعداد: {faNumber(activePeriod.orderCount)} سفارش |
                                    مبلغ کل تسویه: {faNumber(activePeriod.totalNetAmountInNoor)} نور |
                                    تاریخ بسته‌شدن: {formatFullDate(activePeriod.closedAtUtc)}
                                </p>
                            </div>
                        </div>
                        <button
                            type="button"
                            className={styles.settlementBannerArchive__btn}
                            onClick={handleExitArchivePeriod}
                        >
                            <ArrowLeft size={16} />
                            <span>بازگشت به سفارش‌ها</span>
                        </button>
                    </div>
                ) : (
                    <div className={styles.settlementPanel} style={{ marginBottom: '8px' }}>
                        <button
                            type="button"
                            className={styles.settlementPanel__toggle}
                            onClick={() => setIsSettlementPanelOpen((prev) => !prev)}
                            title={isSettlementPanelOpen ? 'بستن پنل تسویه' : 'باز کردن پنل تسویه'}
                            aria-expanded={isSettlementPanelOpen}
                        >
                            <div className={styles.settlementPanel__badge}>
                                <span className={styles.settlementPanel__dot} />
                                <span>
                                    {periodMode === 'current'
                                        ? 'دوره مالی جاری (آماده تسویه)'
                                        : 'دوره مالی جاری'}
                                </span>
                            </div>
                            <ChevronDown
                                size={16}
                                className={`${styles.settlementPanel__chevron} ${isSettlementPanelOpen ? styles['settlementPanel__chevron--open'] : ''}`}
                            />
                        </button>

                        {isSettlementPanelOpen && (
                            <div className={styles.settlementPanel__body}>
                                {canViewSettlements ? (
                                    <div className={styles.settlementPanel__numbers}>
                                        <div className={styles.settlementStatItem}>
                                            <span className={styles.settlementStatItem__label}>میزان درآمد:</span>
                                            <strong className={styles.settlementStatItem__valueSuccess}>
                                                {settlementPreview ? `${faNumber(settlementPreview.totalNetAmountInNoor)} نور` : '—'}
                                            </strong>
                                        </div>
                                        <div className={styles.settlementStatItem}>
                                            <span className={styles.settlementStatItem__label}>تعداد سفارش‌ها:</span>
                                            <strong className={styles.settlementStatItem__value}>
                                                {settlementPreview ? `${faNumber(settlementPreview.orderCount)} سفارش` : '—'}
                                            </strong>
                                        </div>
                                    </div>
                                ) : (
                                    <div />
                                )}

                                <div className={styles.settlementPanel__actions}>
                                    {canViewSettlements && (
                                        <div className={styles.periodSwitch}>
                                            <button
                                                type="button"
                                                className={`${styles.periodSwitch__btn} ${periodMode === 'current' ? styles['periodSwitch__btn--active'] : ''}`}
                                                onClick={() => switchToPeriodMode('current')}
                                            >
                                                دوره جاری
                                            </button>
                                            <button
                                                type="button"
                                                className={`${styles.periodSwitch__btn} ${periodMode === 'all' ? styles['periodSwitch__btn--active'] : ''}`}
                                                onClick={() => switchToPeriodMode('all')}
                                            >
                                                همه تاریخچه
                                            </button>
                                        </div>
                                    )}

                                    {/* دکمه سفارش‌های قدیمی کنار periodSwitch */}
                                    <Link
                                        href="/admin/orders/legacy"
                                        className={styles.archiveBtn}
                                        style={{ textDecoration: 'none' }}
                                        title="مشاهده سفارش‌های قدیمی استرپی (تومانی)"
                                    >
                                        <History size={16} />
                                        <span>سفارش‌های قدیمی</span>
                                    </Link>

                                    {canViewSettlements && (
                                        <button
                                            type="button"
                                            className={styles.archiveBtn}
                                            onClick={() => setIsArchiveModalOpen(true)}
                                            title="مشاهده دوره‌های تسویه‌شده گذشته"
                                        >
                                            <Folder size={16} />
                                            <span>📁 آرشیو دوره‌ها</span>
                                            {periodsTotalCount > 0 && (
                                                <span className={styles.archiveBtn__badge}>
                                                    {faNumber(periodsTotalCount)}
                                                </span>
                                            )}
                                        </button>
                                    )}

                                    {canSettle && (
                                        <button
                                            type="button"
                                            className={styles.settleActionBtn}
                                            disabled={!settlementPreview || (settlementPreview.orderCount ?? 0) === 0}
                                            onClick={() => setIsSettlementModalOpen(true)}
                                        >
                                            <CreditCard size={16} />
                                            <span>بستن دوره و تسویه</span>
                                        </button>
                                    )}
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {/* ── نوار ابزار: تب‌های فیلتر و جستجو ──────────────────── */}
                {!isSettlementListMode ? (
                    <AdminToolbar>
                        <div className={styles.filterTabs}>
                            {TABS.map(({ key, label }) => {
                                const active = !view && tab === key;
                                const count = counts?.[key];
                                return (
                                    <AdminButton
                                        key={key}
                                        variant={active ? 'edit' : 'default'}
                                        onClick={() => setTab(key)}
                                    >
                                        {label}
                                        {count !== null && count !== undefined ? ` (${faNumber(count)})` : ''}
                                    </AdminButton>
                                );
                            })}
                            {view === 'restock' && (
                                <AdminButton variant="edit" onClick={clearView}>
                                    فقط موجودی برنگشته ✕
                                </AdminButton>
                            )}
                        </div>

                        <div className={extraStyles.toolbarEnd}>
                            <AdminSearch
                                placeholder="جستجوی خریدار: نام، نام کاربری یا موبایل..."
                                value={searchInput}
                                onChange={(e) => setSearchInput(e.target.value)}
                                onClear={clearSearch}
                                onSubmit={submitSearch}
                            />
                            <span className={styles.toolbar__count}>
                                {data.hasMore
                                    ? `نمایش ${faNumber(rows.length)} از ${faNumber(data.total)} سفارش`
                                    : `${faNumber(rows.length)} سفارش`}
                            </span>
                        </div>
                    </AdminToolbar>
                ) : (
                    <AdminToolbar>
                        <div className={styles.filterTabs}>
                            <span className={styles.toolbar__count}>
                                {activePeriod
                                    ? `سفارش‌های آرشیو‌شده در «${activePeriod.title || 'دورهٔ بدون عنوان'}»`
                                    : 'سفارش‌های پرداخت‌شده و ارسال‌شده آماده تسویه در دوره جاری'}
                            </span>
                        </div>
                        <div className={extraStyles.toolbarEnd}>
                            <span className={styles.toolbar__count}>
                                {`نمایش ${faNumber(activeRows.length)} از ${faNumber(activeTotalCount)} سفارش`}
                            </span>
                        </div>
                    </AdminToolbar>
                )}

                {!isSettlementListMode && tab === 'action' && !view && data.truncated && (
                    <p className={extraStyles.truncatedNote}>
                        <Info size={14} aria-hidden="true" />
                        فقط ۱۰۰ سفارش اخیرِ منتظر ارسال بررسی شد؛ سفارش‌های قدیمی‌تر را از تب «پرداخت‌شده» ببینید.
                    </p>
                )}

                {/* ── جدول سفارش‌ها ────────────────────────────────────── */}
                {activeError && activeRows.length === 0 ? (
                    <div className={styles.emptyFiltered} role="alert">
                        <p>{activeError}</p>
                        <AdminButton
                            variant="default"
                            onClick={() => (
                                isSettlementListMode
                                    ? loadPeriodOrders({ period: activePeriod, mode: periodMode, page: 1, append: false })
                                    : reload()
                            )}
                        >
                            <RotateCcw size={14} style={{ marginLeft: '4px' }} />
                            تلاش دوباره
                        </AdminButton>
                    </div>
                ) : activeLoading && activeRows.length === 0 ? (
                    <div className={styles.emptyFiltered} style={{ opacity: 0.8 }}>
                        <p>در حال بارگذاری سفارش‌ها از سرور...</p>
                    </div>
                ) : activeRows.length === 0 ? (
                    <div className={styles.emptyFiltered}>
                        <p>
                            {q
                                ? `سفارشی برای «${q}» پیدا نشد.`
                                : view === 'restock'
                                    ? 'سفارشی با موجودی برنگشته نمانده است.'
                                    : isSettlementListMode
                                        ? 'سفارشی در این دوره وجود ندارد.'
                                        : tab === 'action'
                                            ? 'همه‌چیز مرتب است؛ سفارشی منتظر اقدام نیست.'
                                            : 'هیچ سفارشی مطابق با فیلترهای انتخابی یافت نشد.'}
                        </p>
                        {(q || view === 'restock') && !isSettlementListMode && (
                            <AdminButton
                                variant="default"
                                onClick={() => {
                                    if (q) clearSearch();
                                    else clearView();
                                }}
                            >
                                <RotateCcw size={14} style={{ marginLeft: '4px' }} />
                                بازنشانی فیلترها
                            </AdminButton>
                        )}
                    </div>
                ) : (
                    <AdminTable headers={headers}>
                        {isSettlementListMode
                            ? activeRows.map((o) => {
                                const selected = openRow?.orderId === o.orderId;
                                return (
                                    <tr
                                        key={o.orderId}
                                        className={`${styles.table__row} ${selected ? extraStyles.rowSelected : ''}`}
                                        tabIndex={0}
                                        ref={selected ? selectedRowRef : undefined}
                                        onClick={(e) => { selectedRowRef.current = e.currentTarget; openDrawer(o); }}
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter' || e.key === ' ') {
                                                e.preventDefault();
                                                selectedRowRef.current = e.currentTarget;
                                                openDrawer(o);
                                            }
                                        }}
                                        aria-label={`جزئیات سفارش ${shortOrderNumber(o.orderId)}`}
                                    >
                                        <td className={styles.table__id}>
                                            <span dir="ltr">#{shortOrderNumber(o.orderId)}</span>
                                        </td>
                                        <td>
                                            <div className={styles.user_cell}>
                                                <span className={styles.user_cell__name}>{o.buyerName || 'نام ثبت نشده'}</span>
                                                {o.buyerPhone && (
                                                    <span className={styles.user_cell__phone} dir="ltr">{o.buyerPhone}</span>
                                                )}
                                            </div>
                                        </td>
                                        <td>
                                            <AdminBadge
                                                text={activePeriod ? 'تسویه‌شده' : 'آماده تسویه'}
                                                variant="success"
                                            />
                                        </td>
                                        <td className={styles.table__amount}>
                                            <span title={`نور عادی: ${faNumber(o.regularNetAmountInNoor)} · نور هدیه: ${faNumber(o.giftNetAmountInNoor)}`}>
                                                {faNumber(o.netAmountInNoor)} <small>نور</small>
                                            </span>
                                        </td>
                                        <td className={styles.table__date}>
                                            <DateCell value={o.orderCreatedAtUtc} />
                                        </td>
                                        <td className={extraStyles.chevronCell}>
                                            <ChevronLeft size={18} aria-hidden="true" />
                                        </td>
                                    </tr>
                                );
                            })
                            : activeRows.map((o) => {
                                const fin = getFinancialStatusConfig(o.financialStatus);
                                const ship = getRowShippingBadge(o);
                                const carrier = getCarrierReturnBadge(o.carrierReturnStatus);
                                const carrierAlert = getCarrierAlertBadge(o.carrierAlertStatus);
                                const closedRefund = getClosedParcelRefundRowBadge(o.closedParcelRefundStatus);
                                const restock = isRestock(o.orderId) || Boolean(o.restockPending);
                                const selected = openOrderId === o.orderId;
                                return (
                                    <tr
                                        key={o.orderId}
                                        className={`${styles.table__row} ${selected ? extraStyles.rowSelected : ''} ${restock ? extraStyles.rowAlert : ''}`}
                                        tabIndex={0}
                                        ref={selected ? selectedRowRef : undefined}
                                        onClick={(e) => { selectedRowRef.current = e.currentTarget; openDrawer(o); }}
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter' || e.key === ' ') {
                                                e.preventDefault();
                                                selectedRowRef.current = e.currentTarget;
                                                openDrawer(o);
                                            }
                                        }}
                                        aria-label={`جزئیات سفارش ${shortOrderNumber(o.orderId)}`}
                                    >
                                        <td className={styles.table__id}>
                                            <span dir="ltr">#{o.orderNumber}</span>
                                        </td>
                                        <td>
                                            <div className={styles.user_cell}>
                                                <span className={styles.user_cell__name}>{o.buyerName || 'نام ثبت نشده'}</span>
                                                {o.buyerPhone && (
                                                    <span className={styles.user_cell__phone} dir="ltr">{o.buyerPhone}</span>
                                                )}
                                            </div>
                                        </td>
                                        <td>
                                            <div className={styles.status_cell}>
                                                <div className={extraStyles.badgesRow}>
                                                    <span title={fin.tooltip || undefined}>
                                                        <AdminBadge text={fin.label} variant={fin.variant} />
                                                    </span>
                                                    {ship && (
                                                        <span title={ship.tooltip || undefined}>
                                                            <AdminBadge text={ship.label} variant={ship.variant} />
                                                        </span>
                                                    )}
                                                </div>
                                                {(carrier || carrierAlert || closedRefund || restock) && (
                                                    <div className={extraStyles.badgesRow}>
                                                        {carrier && (
                                                            <span data-testid="carrier-return-row-badge" title={carrier.tooltip || undefined}>
                                                                <AdminBadge text={carrier.label} variant={carrier.variant} />
                                                            </span>
                                                        )}
                                                        {carrierAlert && (
                                                            <span data-testid="carrier-alert-row-badge" title={carrierAlert.tooltip || undefined}>
                                                                <AdminBadge text={carrierAlert.label} variant={carrierAlert.variant} />
                                                            </span>
                                                        )}
                                                        {closedRefund && (
                                                            <span data-testid="closed-parcel-refund-row-badge" title={closedRefund.tooltip || undefined}>
                                                                <AdminBadge text={closedRefund.label} variant={closedRefund.variant} />
                                                            </span>
                                                        )}
                                                        {restock && (
                                                            <span title={RESTOCK_BADGE_TOOLTIP}>
                                                                <AdminBadge text="موجودی برنگشته" variant="warning" />
                                                            </span>
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                        </td>
                                        <td className={styles.table__amount}>
                                            <Amount order={o} />
                                        </td>
                                        <td className={styles.table__date}>
                                            <DateCell value={o.createdAt} />
                                        </td>
                                        <td className={extraStyles.chevronCell}>
                                            <ChevronLeft size={18} aria-hidden="true" />
                                        </td>
                                    </tr>
                                );
                            })}
                    </AdminTable>
                )}

                {/* ── بارگذاری تنبل (Lazy Loading) ─────────────────────── */}
                <div ref={sentinelRef} style={{ height: 1 }} aria-hidden="true" />
                <AdminLazyLoad
                    hasMore={activeHasMore}
                    isLoading={activeLoadingMore}
                    loadError={activeLoadError}
                    onLoadMore={loadMore}
                    total={activeTotalCount}
                    currentCount={activeRows.length}
                    itemLabel="سفارش"
                />
            </AdminTableContainer>

            {/* ── کشوی جزئیات کناری ──────────────────────────────────── */}
            {openRow && (
                <OrderDrawer
                    order={openRow}
                    restockPending={isRestock(openRow.orderId)}
                    shareUrl={shareUrl}
                    onClose={closeDrawer}
                    onToast={toast}
                    onChanged={() => { drawerDirty.current = true; }}
                    onCarrierResolved={(status) => {
                        drawerDirty.current = true;
                        const orderId = openRow?.orderId;
                        if (orderId && status) {
                            setData((prev) => ({
                                ...prev,
                                orders: (prev.orders || []).map((row) => (
                                    row.orderId === orderId ? { ...row, carrierReturnStatus: status } : row
                                )),
                            }));
                        }
                        reload({ silent: true, withCounts: true });
                    }}
                    onCarrierAlertResolved={(status) => {
                        drawerDirty.current = true;
                        const orderId = openRow?.orderId;
                        if (orderId && status) {
                            setData((prev) => ({
                                ...prev,
                                orders: (prev.orders || []).map((row) => (
                                    row.orderId === orderId ? { ...row, carrierAlertStatus: status } : row
                                )),
                            }));
                        }
                        reload({ silent: true, withCounts: true });
                    }}
                    onRestockCleared={() => {
                        drawerDirty.current = true;
                        setClearedRestock((prev) => new Set(prev).add(String(openRow.orderId).toLowerCase()));
                    }}
                    onRefundRecorded={(amount) => {
                        drawerDirty.current = true;
                        const orderId = openRow?.orderId;
                        if (orderId) {
                            setData((prev) => ({
                                ...prev,
                                orders: (prev.orders || []).map((row) => (
                                    row.orderId === orderId ? addListedRefund(row, amount) : row
                                )),
                            }));
                        }
                        reload({ silent: true, withCounts: true });
                    }}
                />
            )}

            {/* ── مودال بستن دوره تسویه بای‌مانی ───────────────────────── */}
            <ByeMoneySettlementModal
                isOpen={isSettlementModalOpen}
                onClose={() => setIsSettlementModalOpen(false)}
                onSuccess={handleSettlementSuccess}
                onConflict={handleSettlementConflict}
                preview={settlementPreview}
            />

            {/* ── مودال آرشیو دوره‌های تسویه بای‌مانی ─────────────────── */}
            <ByeMoneySettlementArchiveModal
                isOpen={isArchiveModalOpen}
                onClose={() => setIsArchiveModalOpen(false)}
                activePeriodId={activePeriod?.periodId || null}
                onSelectPeriod={handleSelectArchivePeriod}
            />

            <AdminToastViewport toasts={toasts} onDismiss={dismiss} />
        </div>
    );
}
