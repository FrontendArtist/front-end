'use client';

import AdminSearch from '@/components/admin/Shared/AdminSearch';

/**
 * @file src/components/admin/GatewayReviews/GatewayReviewsList.jsx
 * @description فهرست پرونده‌های رسیدگی به پرداخت سپ همراه با فیلتر و صفحه‌بندی
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import {
    RotateCw,
    AlertCircle,
    Info,
    Inbox,
    ChevronLeft,
    ShieldAlert,
} from 'lucide-react';
import {
    fetchGatewayReviews,
    REASON_CONFIG,
    CASE_STATUS_CONFIG,
    OUTCOME_CONFIG,
    EVIDENCE_STAGE_LABELS,
    formatGatewayReviewError,
} from '@/lib/client/admin/gatewayReviewsClient';
import { AdminTableContainer } from '../Shared/AdminTable';
import AdminPage from '../Shared/AdminPage';
import AdminPageHeader from '../Shared/AdminPageHeader';
import AdminButton from '../Shared/AdminButton';
import { AdminTabs } from '../Shared/AdminTabs';
import AdminSelect from '../Shared/AdminSelect';
import styles from './GatewayReviews.module.scss';

const VIEW_TABS = [
    { id: 'action', label: 'نیازمند اقدام' },
    { id: 'resolved', label: 'رسیدگی‌شده' },
    { id: 'all', label: 'همه' },
];

const PAGE_SIZE_OPTIONS = [10, 25, 50];

const REASON_OPTIONS = [
    { value: 'all', label: 'همه علت‌ها' },
    { value: 'NO_CALLBACK', label: 'عدم دریافت کال‌بک (NO_CALLBACK)' },
    { value: 'VERIFY_UNKNOWN', label: 'استعلام نامعلوم (VERIFY_UNKNOWN)' },
    { value: 'REVERSE_UNKNOWN', label: 'برگشت نامعلوم (REVERSE_UNKNOWN)' },
    { value: 'DELIVERY_UNKNOWN', label: 'تحویل نامعلوم (DELIVERY_UNKNOWN)' },
    { value: 'BANK_CONFLICT', label: 'مغایرت بانکی (BANK_CONFLICT)' },
];

function formatDate(isoString) {
    if (!isoString) return '—';
    try {
        const date = new Date(isoString);
        const dateText = new Intl.DateTimeFormat('fa-IR', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            timeZone: 'Asia/Tehran',
        }).format(date);
        const timeText = new Intl.DateTimeFormat('fa-IR', {
            hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Tehran',
        }).format(date);
        return `${timeText} — ${dateText}`;
    } catch {
        return isoString;
    }
}

function formatShortCaseId(caseId) {
    const raw = String(caseId || '').trim();
    if (!raw) return { short: '—', full: '' };
    const tail = raw.split(':').pop();
    const short = tail.length > 10 ? `${tail.slice(0, 8).toUpperCase()}…` : tail;
    return { short, full: raw };
}

function StatusDotBadge({ variant = 'default', label, title }) {
    const toneClass = styles[`statusItem--${variant}`] || styles['statusItem--default'];
    return (
        <span className={`${styles.statusItem} ${toneClass}`} title={title || label}>
            <span className={styles.statusItem__dot} aria-hidden="true" />
            <span>{label}</span>
        </span>
    );
}

function SkeletonRows() {
    return Array.from({ length: 5 }, (_, i) => (
        <tr key={i} className={styles.skeletonRow} aria-hidden="true">
            {Array.from({ length: 9 }, (__, j) => (
                <td key={j}><span /></td>
            ))}
        </tr>
    ));
}

export default function GatewayReviewsList({ initialData = null }) {
    const [cases, setCases] = useState(initialData?.data || []);
    const [pagination, setPagination] = useState(
        initialData?.pagination || { page: 1, pageSize: 25, total: 0 }
    );
    const [counts, setCounts] = useState(initialData?.counts || null);
    const [page, setPage] = useState(initialData?.pagination?.page || 1);
    const [pageSize, setPageSize] = useState(initialData?.pagination?.pageSize || 25);
    const [activeTab, setActiveTab] = useState('action');
    const [reasonFilter, setReasonFilter] = useState('all');
    const [searchInput, setSearchInput] = useState('');
    const [search, setSearch] = useState('');

    const [loading, setLoading] = useState(false);
    const [errorMsg, setErrorMsg] = useState(null);
    const initialLoad = useRef(Boolean(initialData));
    const requestId = useRef(0);

    // بارگذاری داده‌های پرونده‌ها
    const loadCases = useCallback(async () => {
        const id = ++requestId.current;
        setLoading(true);
        setErrorMsg(null);
        try {
            const query = search
                ? { page, pageSize, search }
                : {
                    page,
                    pageSize,
                    status: activeTab === 'action' ? 'open' : activeTab === 'resolved' ? 'resolved' : 'all',
                    ...(reasonFilter !== 'all'
                        ? { reasonCode: reasonFilter }
                        : activeTab === 'action'
                        ? { excludeReasonCode: 'NO_CALLBACK' }
                        : {}),
                };
            const res = await fetchGatewayReviews(query);
            if (id !== requestId.current) return;
            setCases(res.data || []);
            if (res.pagination) {
                setPagination(res.pagination);
            }
            if (res.counts) {
                setCounts(res.counts);
            }
        } catch (err) {
            if (id !== requestId.current) return;
            const parsed = formatGatewayReviewError(err);
            setErrorMsg(parsed.message);
        } finally {
            if (id === requestId.current) setLoading(false);
        }
    }, [page, pageSize, activeTab, reasonFilter, search]);

    useEffect(() => {
        // اگر اولین رندر است و initialData داریم و هنوز فیلتر تغییر نکرده، مجدد فچ نکنیم
        if (initialLoad.current) {
            initialLoad.current = false;
            return;
        }
        loadCases();
    }, [loadCases]);

    const totalCount = pagination.total || 0;
    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
    const showPageSizeControl = totalCount > PAGE_SIZE_OPTIONS[0];
    const visiblePageSizeOptions = showPageSizeControl
        ? PAGE_SIZE_OPTIONS.filter(
            (size, idx) => size < totalCount || (idx > 0 && PAGE_SIZE_OPTIONS[idx - 1] < totalCount)
        )
        : [];
    const effectivePageSize = visiblePageSizeOptions.includes(pageSize)
        ? pageSize
        : visiblePageSizeOptions[visiblePageSizeOptions.length - 1];
    const isEmpty = !loading && cases.length === 0;

    const faNumber = new Intl.NumberFormat('fa-IR');
    const viewTabs = VIEW_TABS.map((tab) => {
        const rawCount = counts?.[tab.id];
        const hasCount = typeof rawCount === 'number' && Number.isFinite(rawCount);
        return {
            ...tab,
            ...(hasCount ? { count: faNumber.format(rawCount) } : {}),
            ...(tab.id === 'action' && hasCount && rawCount > 0 ? { hot: true } : {}),
        };
    });

    return (
        <AdminPage variant="list">
            <AdminPageHeader
                icon={ShieldAlert}
                title="رسیدگی به پرداخت‌های سپ"
                subtitle="مدیریت، رهگیری و تعیین تکلیف تراکنش‌های معلق و مغایرت‌های درگاه پرداخت سامان‌کیش"
                count={`${faNumber.format(totalCount)} پرونده`}
                actions={
                    <AdminButton
                        variant="secondary"
                        onClick={loadCases}
                        disabled={loading}
                        loading={loading}
                        icon={RotateCw}
                    >
                        {loading ? 'در حال بارگذاری...' : 'به‌روزرسانی'}
                    </AdminButton>
                }
            />

            {/* نوار فیلتر یکپارچه */}
            <div className={styles.filters}>
                <AdminTabs
                    tabs={viewTabs}
                    activeTab={activeTab}
                    onChange={(val) => {
                        setActiveTab(val);
                        setReasonFilter('all');
                        setSearchInput('');
                        setSearch('');
                        setPage(1);
                    }}
                    ariaLabel="فیلتر وضعیت پرونده"
                />

                <div className={styles.filters__group}>
                    <label htmlFor="reason-filter" className={styles.filters__label}>
                        علت پرونده:
                    </label>
                    <AdminSelect
                        id="reason-filter"
                        ariaLabel="علت پرونده"
                        value={reasonFilter}
                        options={REASON_OPTIONS}
                        onChange={(val) => {
                            setReasonFilter(val);
                            setPage(1);
                        }}
                        disabled={Boolean(search)}
                    />
                </div>

                {showPageSizeControl && (
                    <div className={styles.filters__group}>
                        <label htmlFor="pagesize-select" className={styles.filters__label}>
                            تعداد در صفحه:
                        </label>
                        <select
                            id="pagesize-select"
                            value={effectivePageSize}
                            onChange={(e) => {
                                setPageSize(Number(e.target.value));
                                setPage(1);
                            }}
                            className={styles.filters__select}
                        >
                            {visiblePageSizeOptions.map((size) => (
                                <option key={size} value={size}>
                                    {new Intl.NumberFormat('fa-IR').format(size)}
                                </option>
                            ))}
                        </select>
                    </div>
                )}
                <AdminSearch
                    className={styles.filters__search}
                    value={searchInput}
                    onChange={e => setSearchInput(e.target.value.slice(0, 50))}
                    onSubmit={value => { setSearch(value.trim()); setPage(1); }}
                    onClear={() => { setSearchInput(''); setSearch(''); setPage(1); }}
                    placeholder="جستجو با شناسه پرداخت"
                />
            </div>

            {search && (
                <div className={styles.alert} role="status">
                    <Info size={16} aria-hidden="true" />
                    <span>نتایج جستجو از میان کل پرونده‌ها نمایش داده می‌شوند.</span>
                </div>
            )}

            {errorMsg && (
                <div className={`${styles.alert} ${styles['alert--error']}`} role="alert">
                    <AlertCircle size={18} aria-hidden="true" />
                    <span>{errorMsg}</span>
                </div>
            )}

            {/* جدول پرونده‌ها */}
            {isEmpty ? (
                <div className={styles.emptyBox}>
                    <Inbox size={28} aria-hidden="true" />
                    <p>هیچ پرونده‌ای با شرایط انتخابی یافت نشد.</p>
                </div>
            ) : (
                <AdminTableContainer>
                    <div className={styles.tableHost}>
                        <table className={`${styles.table} ${styles.listTable} ${loading && cases.length > 0 ? styles['table--busy'] : ''}`}>
                        <thead>
                            <tr>
                                <th>شماره ارجاع مشتری</th>
                                <th>شناسه پرونده</th>
                                <th>علت ارجاع</th>
                                <th>نتیجهٔ درگاه</th>
                                <th>وضعیت پرونده</th>
                                <th>نتیجهٔ رسیدگی</th>
                                <th>تاریخ ایجاد پرونده</th>
                                <th>اعلان به سیستم مالی</th>
                                <th aria-label="جزئیات" />
                            </tr>
                        </thead>
                        <tbody>
                            {loading && cases.length === 0 ? (
                                <SkeletonRows />
                            ) : (
                                cases.map((c) => {
                                    const reasonMeta = REASON_CONFIG[c.reasonCode] || { label: c.reasonCode, variant: 'default' };
                                    const statusMeta = CASE_STATUS_CONFIG[c.status] || { label: c.status, variant: 'default' };
                                    const outcomeCfg = c.outcomeCode ? (OUTCOME_CONFIG[c.outcomeCode] || { variant: 'default' }) : null;
                                    const bankStage = EVIDENCE_STAGE_LABELS[c.bankResultStage?.toUpperCase()] || c.bankResultStage;
                                    const bankExplanation = [bankStage, c.bankResultDescription].filter(Boolean).join('؛ ');
                                    const caseIdDisplay = formatShortCaseId(c.caseId);
                                    const detailHref = `/admin/gateway-reviews/${encodeURIComponent(c.clientReferenceCode)}`;

                                    return (
                                        <tr
                                            key={c.caseId || c.clientReferenceCode}
                                            className={`${styles.row} ${c.status === 'open' ? styles['row--alert'] : ''}`}
                                            onClick={(e) => {
                                                if (e.target.closest('a, button')) return;
                                                e.currentTarget.querySelector('a[data-row-link]')?.click();
                                            }}
                                        >
                                            <td className={styles.mobileFullCell}>
                                                <span className={styles.codeCell} dir="ltr">{c.clientReferenceCode}</span>
                                            </td>
                                            <td data-label="شناسه پرونده">
                                                <span
                                                    className={styles.caseIdCell}
                                                    dir="ltr"
                                                    aria-label={caseIdDisplay.full ? `شناسه کامل پرونده: ${caseIdDisplay.full}` : undefined}
                                                    title={caseIdDisplay.full || undefined}
                                                >
                                                    {caseIdDisplay.short}
                                                </span>
                                            </td>
                                            <td data-label="علت ارجاع">
                                                <StatusDotBadge
                                                    variant={reasonMeta.variant}
                                                    label={reasonMeta.label}
                                                    title={reasonMeta.desc || reasonMeta.label}
                                                />
                                            </td>
                                            <td data-label="نتیجهٔ درگاه">
                                                {c.bankResultCode != null ? (
                                                    <span className={styles.bankResult}>
                                                        <bdi dir="ltr" className={styles.bankCode}>{c.bankResultCode}</bdi>
                                                        {bankExplanation && (
                                                            <button
                                                                type="button"
                                                                className={styles.bankResultInfo}
                                                                title={bankExplanation}
                                                                aria-label={bankExplanation}
                                                            >
                                                                <Info size={14} aria-hidden="true" />
                                                            </button>
                                                        )}
                                                    </span>
                                                ) : (
                                                    <span className={styles.subText}>—</span>
                                                )}
                                            </td>
                                            <td data-label="وضعیت پرونده">
                                                <StatusDotBadge variant={statusMeta.variant} label={statusMeta.label} />
                                            </td>
                                            <td data-label="نتیجهٔ رسیدگی">
                                                {c.outcomeCode ? (
                                                    <StatusDotBadge
                                                        variant={outcomeCfg.variant}
                                                        label={outcomeCfg.label || c.outcomeDescription || c.outcomeCode}
                                                    />
                                                ) : (
                                                    <span className={styles.subText}>—</span>
                                                )}
                                            </td>
                                            <td data-label="تاریخ ایجاد" className={`${styles.subText} ${styles.dateCell}`}>
                                                <bdi dir="ltr">{formatDate(c.openedAtUtc)}</bdi>
                                            </td>
                                            <td data-label="اعلان مالی" className={styles.mobileFullRow}>
                                                {c.deliveryStatus ? (
                                                    <StatusDotBadge
                                                        variant={
                                                            c.deliveryStatus === 'delivered'
                                                                ? 'success'
                                                                : c.deliveryStatus === 'failed'
                                                                ? 'error'
                                                                : 'warning'
                                                        }
                                                        label={
                                                            c.deliveryStatus === 'delivered'
                                                                ? 'تحویل داده شده'
                                                                : c.deliveryStatus === 'failed'
                                                                ? 'ناموفق'
                                                                : c.deliveryStatus
                                                        }
                                                    />
                                                ) : (
                                                    <span className={styles.subText}>—</span>
                                                )}
                                                {c.deliveryError && (
                                                    <div className={styles.deliveryError}>
                                                        {c.deliveryError}
                                                    </div>
                                                )}
                                            </td>
                                            <td className={`${styles.chevronCell} ${styles.mobileActionsCell}`}>
                                                <Link
                                                    href={detailHref}
                                                    data-row-link="true"
                                                    className={styles.chevronLink}
                                                    aria-label={`${c.status === 'open' ? 'رسیدگی و جزئیات' : 'مشاهده جزئیات'} پرونده ${c.clientReferenceCode}`}
                                                    title={c.status === 'open' ? 'رسیدگی و جزئیات' : 'مشاهده جزئیات'}
                                                >
                                                    <ChevronLeft size={18} aria-hidden="true" />
                                                </Link>
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                    </div>
                </AdminTableContainer>
            )}

            {/* کنترل‌های صفحه‌بندی */}
            {totalPages > 1 && (
                <div className={styles.pagination}>
                    <div className={styles.pagination__info}>
                        صفحه {new Intl.NumberFormat('fa-IR').format(page)} از {new Intl.NumberFormat('fa-IR').format(totalPages)} (مجموع: {new Intl.NumberFormat('fa-IR').format(pagination.total || 0)} مورد)
                    </div>
                    <div className={styles.pagination__controls}>
                        <button
                            type="button"
                            onClick={() => setPage((prev) => Math.max(1, prev - 1))}
                            disabled={page <= 1 || loading}
                            className={styles.pagination__btn}
                        >
                            قبلی
                        </button>
                        {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                            let pageNum = page;
                            if (totalPages <= 5) pageNum = i + 1;
                            else if (page <= 3) pageNum = i + 1;
                            else if (page >= totalPages - 2) pageNum = totalPages - 4 + i;
                            else pageNum = page - 2 + i;

                            return (
                                <button
                                    key={pageNum}
                                    type="button"
                                    onClick={() => setPage(pageNum)}
                                    className={`${styles.pagination__btn} ${page === pageNum ? styles['pagination__btn--active'] : ''}`}
                                    disabled={loading}
                                >
                                    {new Intl.NumberFormat('fa-IR').format(pageNum)}
                                </button>
                            );
                        })}
                        <button
                            type="button"
                            onClick={() => setPage((prev) => Math.min(totalPages, prev + 1))}
                            disabled={page >= totalPages || loading}
                            className={styles.pagination__btn}
                        >
                            بعدی
                        </button>
                    </div>
                </div>
            )}
        </AdminPage>
    );
}
