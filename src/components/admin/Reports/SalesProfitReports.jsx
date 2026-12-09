'use client';

/**
 * @file src/components/admin/Reports/SalesProfitReports.jsx
 * @description گزارش‌های سود فروش بای‌مانی (سفارش‌های فیزیکی و اقلام کالا)
 *
 * داده‌ها از routeهای سروری Next دریافت می‌شوند؛ مقادیر null هرگز صفر نمایش داده نمی‌شوند.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Calendar, Info, RotateCcw } from 'lucide-react';
import { usePermissions } from '@/context/PermissionsContext';
import { ADMIN_PERMISSIONS } from '@/config/adminPermissions';
import { AdminFilterChips, AdminTabs } from '@/components/admin/Shared/AdminTabs';
import { AdminPagination, AdminTable, AdminTableContainer, AdminToolbar } from '@/components/admin/Shared/AdminTable';
import AdminSearch from '@/components/admin/Shared/AdminSearch';
import AdminBadge from '@/components/admin/Shared/AdminBadge';
import AdminButton from '@/components/admin/Shared/AdminButton';
import AdminField, { AdminInput } from '@/components/admin/Shared/AdminField';
import AdminSelect from '@/components/admin/Shared/AdminSelect';
import AdminForbidden from '@/components/admin/Shared/AdminForbidden';
import { AdminEmptyState, AdminErrorState, AdminSkeleton } from '@/components/admin/Shared/AdminStates';
import { DEFAULT_REPORT_PRESET, REPORT_PRESETS, presetRange } from './shamsiReportRange';
import styles from './SalesProfitReports.module.scss';

const TEHRAN_TZ = 'Asia/Tehran';
const DEFAULT_SCOPE_ID = 'TARHE_ELAHI';
const PAGE_SIZE_OPTIONS = [
    { value: '20', label: '۲۰ ردیف' },
    { value: '50', label: '۵۰ ردیف' },
    { value: '100', label: '۱۰۰ ردیف' },
];

const MISSING_COMPONENT_LABELS = {
    SupplyCost: 'نبود قیمت خرید',
    ReferenceRate: 'نبود نرخ نور',
    GiftAllocation: 'نبود سهم هدیه',
};

const TABS = [
    { id: 'summary', label: 'خلاصه', hint: 'جمع کل بازه و جمع هر کالا' },
    { id: 'orders', label: 'سفارش‌ها', hint: 'سود هر سفارش، قبل از هزینه ارسال' },
    { id: 'lines', label: 'ردیف کالا', hint: 'هر قلم خرید، نه جمع یک کالا' },
];

function formatFaNumber(value) {
    if (value === null || value === undefined || value === '') return null;
    const num = Number(value);
    if (Number.isNaN(num)) return null;
    const absText = Math.abs(num).toLocaleString('fa-IR', { maximumFractionDigits: 2 });
    return {
        isNegative: num < 0,
        isPositive: num > 0,
        text: num < 0 ? `-${absText}` : absText,
    };
}

function formatShamsiDate(isoOrYmd, withTime = false) {
    if (!isoOrYmd) return '—';
    const d = /^\d{4}-\d{2}-\d{2}$/.test(isoOrYmd)
        ? new Date(`${isoOrYmd}T12:00:00+03:30`)
        : new Date(isoOrYmd);
    if (Number.isNaN(d.getTime())) return '—';
    const datePart = d.toLocaleDateString('fa-IR', {
        timeZone: TEHRAN_TZ,
        year: 'numeric',
        month: 'short',
        day: 'numeric',
    });
    if (!withTime) return datePart;
    const timePart = d.toLocaleTimeString('fa-IR', {
        timeZone: TEHRAN_TZ,
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    });
    return `${datePart} — ${timePart}`;
}

function localDateToUtcIso(ymd, endOfDay = false) {
    if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
    const suffix = endOfDay ? 'T23:59:59.999+03:30' : 'T00:00:00.000+03:30';
    const d = new Date(`${ymd}${suffix}`);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function shortId(id) {
    if (!id) return '—';
    return String(id).split(':').pop().slice(0, 8).toUpperCase();
}

function MoneyCell({ value, subValue, subUnit = 'ریال', highlightSign = false }) {
    const formatted = formatFaNumber(value);
    const subFormatted = formatFaNumber(subValue);

    return (
        <div className={styles.numCell}>
            {formatted ? (
                <span
                    className={`${styles.numValue} ${
                        formatted.isNegative
                            ? styles.numValueNegative
                            : highlightSign && formatted.isPositive
                                ? styles.numValuePositive
                                : ''
                    }`.trim()}
                >
                    {formatted.text}
                </span>
            ) : (
                <span className={styles.numMuted}>—</span>
            )}
            {subValue !== undefined && (
                <span className={`${styles.numSub} ${subFormatted?.isNegative ? styles.numValueNegative : ''}`.trim()}>
                    {subFormatted ? `${subFormatted.text} ${subUnit}` : '—'}
                </span>
            )}
        </div>
    );
}

function TipHeader({ title, hint }) {
    return (
        <span className={styles.tipHeader} title={hint}>
            {title}
        </span>
    );
}

function shorten(text, max = 28) {
    const value = text == null ? '' : String(text).trim();
    if (!value) return '—';
    if (value.length <= max) return value;
    return `${value.slice(0, max).trimEnd()}…`;
}

function shortToken(value, max = 12) {
    if (!value) return '—';
    const text = String(value);
    if (text.length <= max) return text;
    return `${text.slice(0, max)}…`;
}

function CompletenessBadges({
    status,
    missingComponents,
    hasZeroShipping,
    isAdminFreeOrder,
}) {
    const missingList = Array.isArray(missingComponents) ? missingComponents : [];
    const missingTooltip = missingList
        .map((code) => MISSING_COMPONENT_LABELS[code] || code)
        .join('، ');

    return (
        <div className={styles.statusCell}>
            {status === 'CalculatedBeforeLogistics' ? (
                <span title="محاسبه‌شده؛ هزینه پستکس هنوز در سود نیست">
                    <AdminBadge variant="success" label="کامل" />
                </span>
            ) : status === 'Incomplete' ? (
                <span title={missingTooltip || 'اطلاعات ناقص'}>
                    <AdminBadge variant="warning" label="ناقص" />
                </span>
            ) : (
                <span title={status || undefined}>
                    <AdminBadge variant="default" label={shorten(status, 16)} />
                </span>
            )}

            {hasZeroShipping === true && (
                <span title="مبلغ ارسال ثبت‌شده روی سبد صفر است">
                    <AdminBadge variant="default" label="ارسال صفر" />
                </span>
            )}

            {isAdminFreeOrder === true && (
                <span title="سفارش رایگان ثبت‌شده توسط ادمین">
                    <AdminBadge variant="info" label="رایگان ادمین" />
                </span>
            )}
        </div>
    );
}

function SummaryAmount({ value, emptyHint }) {
    const formatted = formatFaNumber(value);
    if (!formatted) {
        return (
            <span
                className={`${styles.summaryCard__value} ${styles.summaryCard__valueMuted}`}
                title={emptyHint}
            >
                —
            </span>
        );
    }

    return (
        <span
            className={`${styles.summaryCard__value} ${
                formatted.isNegative ? styles.summaryCard__valueNegative : ''
            }`.trim()}
        >
            {formatted.text}
        </span>
    );
}

function LogisticsFigure({ value }) {
    const formatted = formatFaNumber(value);
    if (!formatted) return <span className={styles.numMuted}>—</span>;
    return (
        <span className={formatted.isNegative ? styles.numValueNegative : undefined}>
            {formatted.text} نور
        </span>
    );
}

const SUMMARY_CARDS = [
    { key: 'orderCount', label: 'سفارش‌ها', hint: 'تعداد سفارش‌های فیزیکی این بازه' },
    {
        key: 'incompleteOrderCount',
        label: 'ناقص',
        hint: 'سفارش‌هایی که به‌خاطر نبود قیمت خرید، نرخ نور یا سهم هدیه در جمع مبلغ‌ها نیستند',
    },
    { key: 'netItemsSalesInNoor', label: 'فروش نور', hint: 'فروش خالص سفارش‌های کامل، به نور' },
    { key: 'netItemsSalesInIrr', label: 'فروش ریال', hint: 'همان فروش سفارش‌های کامل، به ریال' },
    { key: 'totalCogsInIrr', label: 'بهای خرید', hint: 'هزینه تأمین سفارش‌های کامل، به ریال' },
    {
        key: 'itemsProfitBeforeGiftInIrr',
        label: 'سود کالا (قبل از هدیه)',
        hint: 'جمع سود کالای سفارش‌های کامل، پیش از کسر هدیه و بدون هزینه ارسال',
    },
    {
        key: 'contributionAfterGiftInIrr',
        label: 'سود پس از هدیه',
        hint: 'همان سفارش‌های کامل پس از کسر معادل ریالی هدیه؛ هنوز بدون هزینه ارسال',
    },
];

function SummaryPanel({ data, headers }) {
    const products = Array.isArray(data?.products) ? data.products : [];
    const incomplete = typeof data?.incompleteOrderCount === 'number' ? data.incompleteOrderCount : 0;
    const incompleteText = formatFaNumber(incomplete);
    const emptyHint = incomplete > 0
        ? 'سفارش کاملی در این بازه نیست؛ مبلغ ناقص صفر نشده است'
        : 'در این بازه سفارشی برای جمع نیست';

    return (
        <div className={styles.summaryPanel}>
            <div className={styles.summaryStrip}>
                {SUMMARY_CARDS.map((card) => (
                    <div className={styles.summaryCard} key={card.key}>
                        <span className={styles.summaryCard__label} title={card.hint}>
                            {card.label}
                        </span>
                        <SummaryAmount value={data?.[card.key]} emptyHint={emptyHint} />
                    </div>
                ))}
            </div>

            {incomplete > 0 && (
                <p className={styles.incompleteNote}>
                    مبلغ کارت‌ها فقط از سفارش‌های کامل است. {incompleteText?.text} سفارش ناقص در جمع نیامده.
                </p>
            )}

            <p className={styles.logisticsNote}>
                جمع ارسال و بسته‌بندی دریافتی (خارج از سود):
                {' '}
                ارسال <LogisticsFigure value={data?.netShippingRevenueInNoor} />
                <span aria-hidden="true"> · </span>
                بسته‌بندی <LogisticsFigure value={data?.packagingReceivedInNoor} />
            </p>

            {products.length === 0 ? (
                <AdminEmptyState
                    title="کالایی در این بازه نیست"
                    description="با تغییر بازه می‌توانید جمع کالاها را ببینید."
                />
            ) : (
                <div className={styles.tableWrap}>
                    <AdminTableContainer>
                        <AdminTable headers={headers}>
                            {products.map((item) => {
                                const incompleteLines = formatFaNumber(item.incompleteLineCount);
                                return (
                                    <tr key={item.externalProductId}>
                                        <td>
                                            <div className={styles.primaryCell}>
                                                <span className={styles.primaryTitle} title={item.productTitle || undefined}>
                                                    {shorten(item.productTitle)}
                                                </span>
                                                <span className={styles.codePill} title={item.externalProductId || undefined}>
                                                    {shortToken(item.externalProductId)}
                                                </span>
                                            </div>
                                        </td>
                                        <td>
                                            <div className={styles.numCell}>
                                                <MoneyCell value={item.netQuantity} />
                                                {item.incompleteLineCount > 0 && (
                                                    <span
                                                        className={styles.incompleteHint}
                                                        title="این ردیف‌ها بهای خرید یا نرخ نور ندارند و در سود کالا نیامده‌اند"
                                                    >
                                                        {incompleteLines?.text} ناقص
                                                    </span>
                                                )}
                                            </div>
                                        </td>
                                        <td><MoneyCell value={item.netSalesInNoor} /></td>
                                        <td><MoneyCell value={item.netSalesInIrr} /></td>
                                        <td><MoneyCell value={item.cogsInIrr} /></td>
                                        <td>
                                            <MoneyCell value={item.profitBeforeGiftInIrr} highlightSign />
                                        </td>
                                    </tr>
                                );
                            })}
                        </AdminTable>
                    </AdminTableContainer>
                </div>
            )}
        </div>
    );
}

export default function SalesProfitReports() {
    const { hasPermission, isLoaded } = usePermissions();
    const hasAccess = !isLoaded || hasPermission(ADMIN_PERMISSIONS.REPORTS_FINANCIAL_VIEW);

    const [activeTab, setActiveTab] = useState('summary');
    const [preset, setPreset] = useState(DEFAULT_REPORT_PRESET);
    const [fromDate, setFromDate] = useState('');
    const [toDate, setToDate] = useState('');
    const [productSearchInput, setProductSearchInput] = useState('');
    const [externalProductId, setExternalProductId] = useState('');
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(20);

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [forbidden, setForbidden] = useState(false);
    const [reportData, setReportData] = useState(null);

    const fetchReport = useCallback(async (signal) => {
        if (!hasAccess) return;
        if (!fromDate || !toDate) {
            return;
        }
        if (fromDate > toDate) {
            setLoading(false);
            setError('تاریخ شروع باید پیش از تاریخ پایان باشد.');
            setReportData(null);
            return;
        }
        const fromUtcMs = Date.parse(localDateToUtcIso(fromDate, false));
        const toUtcMs = Date.parse(localDateToUtcIso(toDate, true));
        if (toUtcMs - fromUtcMs > 370 * 24 * 60 * 60 * 1000) {
            setLoading(false);
            setError('بازه حداکثر ۳۷۰ روز است. یک سال شمسی در همین حد جا می‌شود؛ دورهٔ بلندتر را بخش‌بخش ببینید.');
            setReportData(null);
            return;
        }
        setLoading(true);
        setError('');
        setForbidden(false);

        const params = new URLSearchParams();
        params.set('ScopeId', DEFAULT_SCOPE_ID);
        if (activeTab !== 'summary') {
            params.set('Page', String(page));
            params.set('PageSize', String(pageSize));
        }

        const fromUtc = localDateToUtcIso(fromDate, false);
        const toUtc = localDateToUtcIso(toDate, true);
        if (fromUtc) params.set('FromUtc', fromUtc);
        if (toUtc) params.set('ToUtc', toUtc);

        if (activeTab === 'lines' && externalProductId.trim()) {
            params.set('ExternalProductId', externalProductId.trim());
        }

        const endpoint =
            activeTab === 'summary'
                ? `/api/admin/reports/sales-profit-summary?${params.toString()}`
                : activeTab === 'orders'
                    ? `/api/admin/reports/physical-order-margins?${params.toString()}`
                    : `/api/admin/reports/product-sales-lines?${params.toString()}`;

        try {
            const res = await fetch(endpoint, { cache: 'no-store', signal });
            const json = await res.json().catch(() => ({}));

            if (res.status === 401 || res.status === 403) {
                setForbidden(true);
                setReportData(null);
                return;
            }

            if (!res.ok) {
                const firstError = Array.isArray(json?.errors)
                    ? json.errors.find((item) => typeof item === 'string' && item.trim())
                    : '';
                setError(firstError || json?.error || json?.title || 'خطا در دریافت گزارش مالی.');
                setReportData(null);
                return;
            }

            setReportData(json);
        } catch (err) {
            if (err?.name === 'AbortError') return;
            setError('خطا در برقراری ارتباط با سرور.');
            setReportData(null);
        } finally {
            setLoading(false);
        }
    }, [activeTab, externalProductId, fromDate, hasAccess, page, pageSize, toDate]);

    useEffect(() => {
        const range = presetRange(DEFAULT_REPORT_PRESET);
        setPreset(DEFAULT_REPORT_PRESET);
        setFromDate(range.fromDate);
        setToDate(range.toDate);
    }, []);

    useEffect(() => {
        const controller = new AbortController();
        fetchReport(controller.signal);
        return () => controller.abort();
    }, [fetchReport]);

    const handleTabChange = (nextTab) => {
        if (nextTab === activeTab) return;
        setActiveTab(nextTab);
        setPage(1);
    };

    const applyPreset = (nextPreset) => {
        const range = presetRange(nextPreset);
        setPreset(nextPreset);
        setFromDate(range.fromDate);
        setToDate(range.toDate);
        setPage(1);
    };

    const handleResetFilters = () => {
        applyPreset(DEFAULT_REPORT_PRESET);
        setProductSearchInput('');
        setExternalProductId('');
    };

    const handleSearchSubmit = () => {
        setExternalProductId(productSearchInput.trim());
        setPage(1);
    };

    const handleSearchClear = () => {
        setProductSearchInput('');
        setExternalProductId('');
        setPage(1);
    };

    const items = useMemo(() => (Array.isArray(reportData?.items) ? reportData.items : []), [reportData]);
    const totalCount = typeof reportData?.totalCount === 'number' ? reportData.totalCount : null;
    const zeroShippingCount =
        typeof reportData?.summary?.physicalOrdersWithZeroShippingRevenueCount === 'number'
            ? reportData.summary.physicalOrdersWithZeroShippingRevenueCount
            : null;
    const totalPages = totalCount !== null ? Math.max(1, Math.ceil(totalCount / pageSize)) : 1;

    const detailHeaders = useMemo(
        () => [
            TipHeader({ title: 'فروش نور', hint: 'فروش خالص کالا به نور، پس از تخفیف' }),
            TipHeader({ title: 'فروش ریال', hint: 'همان فروش به ریال با نرخ مرجع' }),
            TipHeader({ title: 'تخفیف', hint: 'جمع تخفیف قلم و کوپن، به نور' }),
            TipHeader({ title: 'بهای خرید', hint: 'هزینه تأمین کالا به ریال' }),
            TipHeader({ title: 'سود کالا', hint: 'سود کالا پیش از کسر هدیه و هزینه ارسال' }),
            TipHeader({ title: 'هدیه', hint: 'نور هدیه مصرف‌شده؛ معادل ریال زیر عدد است' }),
            TipHeader({ title: 'پس از هدیه', hint: 'سود کالا پس از کسر هدیه؛ هنوز بدون هزینه ارسال' }),
            TipHeader({ title: 'ارسال', hint: 'مبلغ ارسال دریافتی از مشتری؛ داخل سود نیست' }),
            TipHeader({ title: 'بسته‌بندی', hint: 'مبلغ بسته‌بندی دریافتی؛ داخل سود نیست' }),
            'وضعیت',
        ],
        [],
    );

    const orderHeaders = useMemo(
        () => ['سفارش', ...detailHeaders],
        [detailHeaders],
    );

    const lineHeaders = useMemo(
        () => ['کالا', ...detailHeaders],
        [detailHeaders],
    );

    const productHeaders = useMemo(
        () => [
            TipHeader({ title: 'کالا', hint: 'نام کامل و شناسه در راهنمای هر ردیف' }),
            TipHeader({ title: 'تعداد', hint: 'تعداد خالص فروش در این بازه' }),
            TipHeader({ title: 'فروش نور', hint: 'فروش خالص همه ردیف‌های این کالا، به نور' }),
            TipHeader({ title: 'فروش ریال', hint: 'فقط ردیف‌هایی که نرخ نور و بهای خرید دارند' }),
            TipHeader({ title: 'بهای خرید', hint: 'هزینه تأمین همان ردیف‌های قابل محاسبه، به ریال' }),
            TipHeader({
                title: 'سود کالا (قبل از هدیه)',
                hint: 'فروش ریالی منهای بهای خرید. هدیه و هزینه ارسال در این ستون نیست و با کارت «سود پس از هدیه» یکی نیست.',
            }),
        ],
        [],
    );

    if (!hasAccess || forbidden) {
        return (
            <AdminForbidden
                title="عدم دسترسی به گزارش‌های مالی"
                description="برای مشاهدهٔ گزارش سود فروش، مجوز «Reports.Financial.View» یا نقش مدیر مالی لازم است."
            />
        );
    }

    const totalCountFormatted = formatFaNumber(totalCount);
    const zeroShippingFormatted = formatFaNumber(zeroShippingCount);

    return (
        <div className={styles.root}>
            <div className={styles.infoBanner} role="note">
                <Info size={18} className={styles.infoBanner__icon} aria-hidden="true" />
                <span>
                    هزینه واقعی ارسال پستکس هنوز ثبت نشده است؛ بنابراین سود نمایش‌داده‌شده قبل از کسر هزینه ارسال و بسته‌بندی است.
                </span>
            </div>

            <AdminToolbar>
                <AdminTabs
                    tabs={TABS}
                    activeTab={activeTab}
                    onChange={handleTabChange}
                    ariaLabel="بخش‌های گزارش سود فروش"
                />
            </AdminToolbar>

            {activeTab !== 'summary' && (
                <div className={styles.summaryStrip}>
                    <div className={styles.summaryCard}>
                        <span className={styles.summaryCard__label}>
                            {activeTab === 'orders' ? 'تعداد سفارش‌ها' : 'تعداد ردیف‌های فروش'}
                        </span>
                        <span
                            className={`${styles.summaryCard__value} ${
                                !totalCountFormatted ? styles.summaryCard__valueMuted : ''
                            }`.trim()}
                        >
                            {totalCountFormatted ? totalCountFormatted.text : '—'}
                        </span>
                    </div>

                    {activeTab === 'orders' && (
                        <div className={styles.summaryCard}>
                            <span className={styles.summaryCard__label} title="سبدهایی که مبلغ ارسال ثبت‌شده‌شان صفر است">
                                ارسال صفر
                            </span>
                            <span
                                className={`${styles.summaryCard__value} ${
                                    !zeroShippingFormatted ? styles.summaryCard__valueMuted : ''
                                }`.trim()}
                            >
                                {zeroShippingFormatted ? zeroShippingFormatted.text : '—'}
                            </span>
                        </div>
                    )}
                </div>
            )}

            <div className={styles.filtersBar}>
                <AdminFilterChips
                    chips={REPORT_PRESETS.map((item) => ({
                        id: item.id,
                        label: item.label,
                        active: preset === item.id,
                        onClick: () => applyPreset(item.id),
                    }))}
                />
                <div className={styles.dateFilters}>
                    <div className={styles.dateField}>
                        <AdminField label="از تاریخ" htmlFor="sales-profit-from-date">
                            <AdminInput
                                id="sales-profit-from-date"
                                type="date"
                                value={fromDate}
                                onChange={(e) => {
                                    setFromDate(e.target.value);
                                    setPreset(null);
                                    setPage(1);
                                }}
                            />
                        </AdminField>
                        {fromDate && (
                            <span className={styles.shamsiHint}>
                                <Calendar size={12} aria-hidden="true" />
                                {formatShamsiDate(fromDate)}
                            </span>
                        )}
                    </div>

                    <div className={styles.dateField}>
                        <AdminField label="تا تاریخ" htmlFor="sales-profit-to-date">
                            <AdminInput
                                id="sales-profit-to-date"
                                type="date"
                                value={toDate}
                                onChange={(e) => {
                                    setToDate(e.target.value);
                                    setPreset(null);
                                    setPage(1);
                                }}
                            />
                        </AdminField>
                        {toDate && (
                            <span className={styles.shamsiHint}>
                                <Calendar size={12} aria-hidden="true" />
                                {formatShamsiDate(toDate)}
                            </span>
                        )}
                    </div>
                </div>

                <div className={styles.searchGroup}>
                    {activeTab === 'lines' && (
                        <AdminSearch
                            value={productSearchInput}
                            onChange={setProductSearchInput}
                            onSubmit={handleSearchSubmit}
                            onClear={handleSearchClear}
                            placeholder="شناسه کالا (ExternalProductId)..."
                            ariaLabel="جستجوی شناسه کالا"
                        />
                    )}

                    {activeTab !== 'summary' && (
                        <div className={styles.pageSizeField}>
                            <AdminField label="تعداد در صفحه" htmlFor="sales-profit-page-size">
                                <AdminSelect
                                    id="sales-profit-page-size"
                                    value={String(pageSize)}
                                    options={PAGE_SIZE_OPTIONS}
                                    onChange={(e) => {
                                        setPageSize(Number(e.target.value) || 20);
                                        setPage(1);
                                    }}
                                />
                            </AdminField>
                        </div>
                    )}

                    {(preset !== DEFAULT_REPORT_PRESET || externalProductId) && (
                        <AdminButton
                            variant="secondary"
                            size="sm"
                            icon={RotateCcw}
                            onClick={handleResetFilters}
                        >
                            پاک کردن فیلترها
                        </AdminButton>
                    )}
                </div>
            </div>

            {loading ? (
                <AdminSkeleton variant="rows" count={6} />
            ) : error ? (
                <AdminErrorState message={error} onRetry={() => fetchReport()} />
            ) : activeTab === 'summary' ? (
                <SummaryPanel data={reportData} headers={productHeaders} />
            ) : items.length === 0 ? (
                <AdminEmptyState
                    title="گزارشی یافت نشد"
                    description="با فیلترهای انتخاب‌شده موردی برای نمایش وجود ندارد."
                />
            ) : (
                <div className={styles.tableWrap}>
                    <AdminTableContainer>
                        {activeTab === 'orders' ? (
                            <AdminTable headers={orderHeaders}>
                                {items.map((item) => {
                                    const itemCountFa = formatFaNumber(item.itemCount);
                                    const netQtyFa = formatFaNumber(item.totalNetQuantity);
                                    return (
                                        <tr key={item.cartId}>
                                            <td>
                                                <div className={styles.primaryCell}>
                                                    <div className={styles.metaRow}>
                                                        <span className={styles.codePill} title={item.cartId}>
                                                            {shortId(item.cartId)}
                                                        </span>
                                                        <span>{formatShamsiDate(item.purchasedAtUtc, true)}</span>
                                                    </div>
                                                    <div className={styles.metaRow}>
                                                        <span>
                                                            {itemCountFa ? `${itemCountFa.text} قلم` : '—'}
                                                        </span>
                                                        <span>
                                                            {netQtyFa ? `${netQtyFa.text} عدد` : '—'}
                                                        </span>
                                                    </div>
                                                </div>
                                            </td>
                                            <td><MoneyCell value={item.netItemsSalesInNoor} /></td>
                                            <td><MoneyCell value={item.netItemsSalesInIrr} /></td>
                                            <td><MoneyCell value={item.totalDiscountInNoor} /></td>
                                            <td><MoneyCell value={item.totalCogsInIrr} /></td>
                                            <td>
                                                <MoneyCell
                                                    value={item.itemsProfitBeforeIncentivesInIrr}
                                                    highlightSign
                                                />
                                            </td>
                                            <td>
                                                <MoneyCell
                                                    value={item.netGiftConsumedInNoor}
                                                    subValue={item.netGiftConsumedInIrr}
                                                    subUnit="ریال"
                                                />
                                            </td>
                                            <td>
                                                <MoneyCell
                                                    value={item.orderContributionAfterGiftInIrr}
                                                    highlightSign
                                                />
                                            </td>
                                            <td><MoneyCell value={item.netShippingRevenueInNoor} /></td>
                                            <td><MoneyCell value={item.packagingAmountInNoor} /></td>
                                            <td>
                                                <CompletenessBadges
                                                    status={item.profitCompletenessStatus}
                                                    missingComponents={item.missingComponents}
                                                    hasZeroShipping={item.hasPhysicalShipmentWithZeroShippingRevenue}
                                                    isAdminFreeOrder={item.isAdminFreeOrder}
                                                />
                                            </td>
                                        </tr>
                                    );
                                })}
                            </AdminTable>
                        ) : (
                            <AdminTable headers={lineHeaders}>
                                {items.map((item) => {
                                    const netQtyFa = formatFaNumber(item.netQuantity);
                                    const qtyFa = formatFaNumber(item.quantity);
                                    return (
                                        <tr key={item.purchaseId}>
                                            <td>
                                                <div className={styles.primaryCell}>
                                                    <span className={styles.primaryTitle} title={item.productTitle || undefined}>
                                                        {shorten(item.productTitle)}
                                                    </span>
                                                    <div className={styles.metaRow}>
                                                        <span className={styles.codePill} title={item.externalProductId || undefined}>
                                                            {shortToken(item.externalProductId)}
                                                        </span>
                                                        <span className={styles.codePill} title={item.cartId}>
                                                            {shortId(item.cartId)}
                                                        </span>
                                                    </div>
                                                    <div className={styles.metaRow}>
                                                        <span>{formatShamsiDate(item.purchasedAtUtc, true)}</span>
                                                        <span>
                                                            تعداد خالص: {netQtyFa ? netQtyFa.text : '—'}
                                                            {qtyFa ? ` از ${qtyFa.text}` : ''}
                                                        </span>
                                                    </div>
                                                </div>
                                            </td>
                                            <td><MoneyCell value={item.netSalesInNoor} /></td>
                                            <td><MoneyCell value={item.netSalesInIrr} /></td>
                                            <td><MoneyCell value={item.totalDiscountInNoor} /></td>
                                            <td><MoneyCell value={item.cogsInIrr} /></td>
                                            <td>
                                                <MoneyCell
                                                    value={item.productProfitInIrr}
                                                    highlightSign
                                                />
                                            </td>
                                            <td>
                                                <MoneyCell
                                                    value={item.netGiftConsumedInNoor}
                                                    subValue={item.netGiftConsumedInIrr}
                                                    subUnit="ریال"
                                                />
                                            </td>
                                            <td>
                                                <MoneyCell
                                                    value={item.itemContributionAfterGiftInIrr}
                                                    highlightSign
                                                />
                                            </td>
                                            <td><MoneyCell value={item.cartNetShippingRevenueInNoor} /></td>
                                            <td><MoneyCell value={item.cartPackagingAmountInNoor} /></td>
                                            <td>
                                                <CompletenessBadges
                                                    status={item.profitCompletenessStatus}
                                                    missingComponents={item.missingComponents}
                                                />
                                            </td>
                                        </tr>
                                    );
                                })}
                            </AdminTable>
                        )}
                    </AdminTableContainer>

                    <div className={styles.paginationBar}>
                        <span className={styles.paginationInfo}>
                            صفحه {formatFaNumber(page)?.text || '۱'} از {formatFaNumber(totalPages)?.text || '۱'}
                        </span>
                        <AdminPagination
                            currentPage={page}
                            totalPages={totalPages}
                            onPageChange={setPage}
                        />
                    </div>
                </div>
            )}
        </div>
    );
}
