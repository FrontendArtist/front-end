'use client';

/**
 * @file src/components/admin/Reports/SalesProfitReports.jsx
 * @description گزارش‌های سود فروش بای‌مانی (سفارش‌های فیزیکی و اقلام کالا)
 *
 * داده‌ها از routeهای سروری Next دریافت می‌شوند؛ مقادیر null هرگز صفر نمایش داده نمی‌شوند.
 */

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronUp, Info, RotateCcw, Ticket } from 'lucide-react';
import { usePermissions } from '@/context/PermissionsContext';
import { ADMIN_PERMISSIONS } from '@/config/adminPermissions';
import { AdminTabs } from '@/components/admin/Shared/AdminTabs';
import { AdminPagination, AdminTable, AdminTableContainer, AdminToolbar } from '@/components/admin/Shared/AdminTable';
import AdminSearch from '@/components/admin/Shared/AdminSearch';
import AdminButton from '@/components/admin/Shared/AdminButton';
import AdminSelect from '@/components/admin/Shared/AdminSelect';
import AdminForbidden from '@/components/admin/Shared/AdminForbidden';
import { AdminEmptyState, AdminErrorState, AdminSkeleton } from '@/components/admin/Shared/AdminStates';
import ShamsiDatePicker from '@/components/ui/ShamsiDatePicker/ShamsiDatePicker';
import { formatShamsiDate } from '@/lib/shamsiCalendar';
import { DEFAULT_REPORT_PRESET, presetRange } from './shamsiReportRange';
import styles from './SalesProfitReports.module.scss';

const DEFAULT_SCOPE_ID = 'TARHE_ELAHI';
const PAGE_SIZE_OPTIONS = [
    { value: '20', label: '۲۰ ردیف' },
    { value: '50', label: '۵۰ ردیف' },
    { value: '100', label: '۱۰۰ ردیف' },
];

const TABS = [
    { id: 'summary', label: 'نمای کلی', hint: 'جمع کل بازه و جمع هر کالا' },
    { id: 'orders', label: 'سود سفارش‌ها', hint: 'کوپن، هدیه و سود هر سفارش' },
    { id: 'lines', label: 'جزئیات کالاها', hint: 'هر قلم خرید، با تخفیف خود کالا' },
];

const MISSING_HINTS = {
    SupplyCost: 'بهای خرید این قلم ثبت نشده است.',
    ReferenceRate: 'نرخ نور این خرید ثبت نشده است.',
    GiftAllocation: 'سهم هدیه این خرید ثبت نشده است.',
    SalesIrr: 'معادل تومانی فروش، به‌خاطر نبود نرخ نور، حساب نشده است.',
    Packaging: 'بسته‌بندی این سفارش ثبت نشده است.',
};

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

function normalizeSearchText(value) {
    if (!value) return '';
    return String(value)
        .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
        .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
        .replace(/ي/g, 'ی')
        .replace(/ك/g, 'ک')
        .trim()
        .replace(/\s+/g, ' ')
        .toLowerCase();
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

function discountOrZero(value) {
    return value === null || value === undefined || value === '' ? 0 : value;
}

function tomanFromIrr(value) {
    if (value === null || value === undefined || value === '') return null;
    const num = Number(value);
    return Number.isNaN(num) ? null : num / 10;
}

function missingHint(codes, fallback) {
    const list = Array.isArray(codes) ? codes : [];
    if (list.length === 0) return fallback || null;
    return list.map((code) => MISSING_HINTS[code] || code).join(' ');
}

function MissingMark({ hint }) {
    if (!hint) return null;
    return (
        <span className={styles.missingMark} title={hint}>
            <AlertTriangle size={14} aria-label={hint} />
        </span>
    );
}

function asRates(value) {
    if (Array.isArray(value)) return value;
    if (value === null || value === undefined || value === '') return [];
    return [value];
}

function RateCell({ rates }) {
    const list = asRates(rates).filter((rate) => Number(rate) > 0);
    if (list.length === 0) {
        return (
            <div className={styles.numCell}>
                <span className={styles.numMuted}>
                    —
                    <MissingMark hint={MISSING_HINTS.ReferenceRate} />
                </span>
            </div>
        );
    }
    const text = list.map((rate) => formatFaNumber(rate)?.text).filter(Boolean).join('، ');
    return (
        <div className={styles.rateCell} title="نرخ نور در زمان ثبت سفارش، به ریال برای هر نور">
            <span className={styles.rateValue}>{text}</span>
        </div>
    );
}

function MoneyCell({ value, subValue, subUnit = 'تومان', highlightSign = false, missing }) {
    const formatted = formatFaNumber(value);
    const subFormatted = formatFaNumber(subValue);
    const showSub = subValue !== undefined && formatted?.isPositive;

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
                <span className={styles.numMuted}>
                    —
                    <MissingMark hint={missing} />
                </span>
            )}
            {showSub && (
                <span className={`${styles.numSub} ${subFormatted?.isNegative ? styles.numValueNegative : ''}`.trim()}>
                    {subFormatted ? `${subFormatted.text} ${subUnit}` : '—'}
                    {!subFormatted && <MissingMark hint={missing} />}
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

function KpiCard({
    label,
    hint,
    value,
    unit = 'تومان',
    subtitle,
    emptyHint,
    missing,
    highlight = false,
}) {
    const formatted = formatFaNumber(value);
    const valueClass = [
        styles.kpiCard__value,
        !formatted ? styles.kpiCard__valueMuted : '',
        formatted?.isNegative ? styles.kpiCard__valueNegative : '',
        highlight && formatted?.isPositive ? styles.kpiCard__valuePositive : '',
    ]
        .filter(Boolean)
        .join(' ');

    return (
        <div className={`${styles.kpiCard} ${highlight ? styles['kpiCard--highlight'] : ''}`.trim()}>
            <span className={styles.kpiCard__label} title={hint}>
                {label}
            </span>
            <div className={styles.kpiCard__figure}>
                <span className={valueClass} title={!formatted ? emptyHint : undefined}>
                    {formatted ? formatted.text : '—'}
                    {!formatted && <MissingMark hint={missing} />}
                </span>
                {formatted && unit && <span className={styles.kpiCard__unit}>{unit}</span>}
            </div>
            {subtitle !== undefined && (
                <span className={styles.kpiCard__sub}>{subtitle}</span>
            )}
        </div>
    );
}

function SummaryPanel({ data, headers, searchText, onSelectProduct }) {
    const products = Array.isArray(data?.products) ? data.products : [];
    const normalizedSearch = normalizeSearchText(searchText);
    const filteredProducts = useMemo(() => {
        if (!normalizedSearch) return products;
        return products.filter((item) => {
            const title = normalizeSearchText(item.productTitle);
            const code = normalizeSearchText(item.externalProductId);
            return title.includes(normalizedSearch) || code.includes(normalizedSearch);
        });
    }, [normalizedSearch, products]);
    const orderCount = formatFaNumber(data?.orderCount);
    const shippingNoor = formatFaNumber(data?.netShippingRevenueInNoor);
    const packagingNoor = formatFaNumber(data?.packagingReceivedInNoor);
    const itemDiscountNoor = formatFaNumber(data?.totalItemDiscountInNoor);
    const excludedCount = typeof data?.incompleteOrderCount === 'number' ? data.incompleteOrderCount : 0;
    const excludedCountText = formatFaNumber(excludedCount);
    const excludedSales = formatFaNumber(data?.excludedOrdersNetSalesInNoor);
    const unrecordedPackaging = typeof data?.packagingUnrecordedOrderCount === 'number'
        ? data.packagingUnrecordedOrderCount
        : 0;
    const unrecordedText = formatFaNumber(unrecordedPackaging);
    const hasCompleteOrder = Number(data?.completeOrderCount) > 0;
    const gap = (value, hint) => (hasCompleteOrder && (value === null || value === undefined) ? hint : null);

    const emptyHint = 'در این بازه سفارش کاملی برای جمع نیست';

    return (
        <div className={styles.summaryPanel}>
            {excludedCount > 0 && (
                <div className={`${styles.infoBanner} ${styles.warningBanner}`} role="status" aria-label="سفارش‌های خارج از جمع">
                    <AlertTriangle size={14} className={styles.infoBanner__icon} aria-hidden="true" />
                    <span>
                        {excludedCountText ? excludedCountText.text : excludedCount} سفارش به‌خاطر نبود قیمت خرید، نرخ نور یا سهم هدیه در کارت‌های جمع نیست.
                        {excludedSales ? ` فروش این سفارش‌ها ${excludedSales.text} نور است و در جدول کالا آمده است.` : ''}
                    </span>
                </div>
            )}
            <div className={styles.kpiGrid}>
                <KpiCard
                    label="فروش کل"
                    hint="فروش خالص کالا پس از لغو، به نور. نور هدیه داخل این فروش است و در سود ناخالص جدا کم می‌شود."
                    value={data?.netItemsSalesInNoor}
                    unit="نور"
                    emptyHint={emptyHint}
                />
                <KpiCard
                    label="بهای خرید"
                    hint="هزینه تأمین خالص، به تومان. قیمت خرید کالا به ریال ذخیره شده و اینجا بر ده تقسیم می‌شود."
                    value={tomanFromIrr(data?.totalCogsInIrr)}
                    emptyHint={emptyHint}
                    missing={gap(data?.totalCogsInIrr, MISSING_HINTS.SupplyCost)}
                />
                <KpiCard
                    label="تخفیف کوپن"
                    hint="کوپن سطح سفارش، پس از لغو. از فروش دوباره کم نمی‌شود."
                    value={data?.totalCouponDiscountInNoor}
                    unit="نور"
                    emptyHint={emptyHint}
                    subtitle={
                        data?.totalCouponDiscountInNoor != null && itemDiscountNoor
                            ? `تخفیف کالا ${itemDiscountNoor.text} نور`
                            : undefined
                    }
                />
                <KpiCard
                    label="نور هدیه"
                    hint="نور هدیهٔ مصرف‌شده روی کالا. این مقدار از سود ناخالص کالا کم شده و درآمد حساب نمی‌شود."
                    value={data?.netGiftConsumedInNoor}
                    unit="نور"
                    emptyHint={emptyHint}
                    missing={gap(data?.netGiftConsumedInNoor, MISSING_HINTS.GiftAllocation)}
                />
                <KpiCard
                    label="سود ناخالص کالا"
                    hint="فروش نور عادی پس از کسر هدیه، منهای بهای خرید با نرخ همان سفارش. ارسال و بسته‌بندی داخل این عدد نیست."
                    value={data?.itemsProfitInNoor}
                    unit="نور"
                    subtitle="بدون ارسال و بسته‌بندی"
                    emptyHint={emptyHint}
                    missing={gap(data?.itemsProfitInNoor, MISSING_HINTS.ReferenceRate)}
                    highlight
                />
            </div>

            <div className={styles.logisticsStack} role="status" aria-label="آمار تکمیلی بازه">
                <div className={styles.logisticsRow}>
                    <span>تعداد سفارش</span>
                    <strong>{orderCount ? orderCount.text : '—'}</strong>
                </div>
                <div className={styles.logisticsRow}>
                    <span>ارسال دریافتی از مشتری</span>
                    <strong>{shippingNoor ? `${shippingNoor.text} نور` : '—'}</strong>
                </div>
                <div className={styles.logisticsRow}>
                    <span>بسته‌بندی دریافتی از مشتری</span>
                    <strong>{packagingNoor ? `${packagingNoor.text} نور` : '۰ نور'}</strong>
                    <MissingMark
                        hint={unrecordedPackaging > 0
                            ? `بسته‌بندی ${unrecordedText?.text || unrecordedPackaging} سفارش ثبت نشده و در این جمع نیست.`
                            : null}
                    />
                </div>
            </div>

            {products.length === 0 ? (
                <AdminEmptyState
                    title="کالایی در این بازه نیست"
                    description="با تغییر بازه می‌توانید جمع کالاها را ببینید."
                />
            ) : filteredProducts.length === 0 ? (
                <AdminEmptyState
                    title="کالایی با این نام یا شناسه یافت نشد"
                    description="عبارت جستجو را تغییر دهید یا پاک کنید."
                />
            ) : (
                <div className={styles.tableWrap}>
                    <AdminTableContainer>
                        <AdminTable headers={headers} className={styles.summaryTable}>
                            {filteredProducts.map((item, index) => {
                                const rowKey = item.externalProductId
                                    ? `${item.externalProductId}-${index}`
                                    : `product-${index}`;

                                return (
                                    <tr
                                        key={rowKey}
                                        className={item.externalProductId ? styles.clickableRow : undefined}
                                        onClick={() => item.externalProductId && onSelectProduct(item.externalProductId)}
                                        title={item.externalProductId ? 'مشاهده ردیف‌های فروش این کالا' : undefined}
                                    >
                                        <td className={styles.mobileFullCell}>
                                            <div className={styles.primaryCell}>
                                                <span className={styles.primaryTitle} title={item.productTitle || undefined}>
                                                    {shorten(item.productTitle, 36)}
                                                </span>
                                                <span
                                                    className={styles.productCode}
                                                    title={item.externalProductId || undefined}
                                                >
                                                    {item.externalProductId || '—'}
                                                </span>
                                            </div>
                                        </td>
                                        <td data-label="نرخ سفارش (ریال)">
                                            <RateCell rates={item.referenceRialPerNoorRates} />
                                        </td>
                                        <td data-label="تعداد"><MoneyCell value={item.netQuantity} /></td>
                                        <td data-label="جمع فروش (نور)">
                                            <MoneyCell value={item.netSalesInNoor} />
                                        </td>
                                        <td data-label="بهای خرید (تومان)">
                                            <MoneyCell
                                                value={tomanFromIrr(item.cogsInIrr)}
                                                missing={item.cogsInIrr == null ? MISSING_HINTS.SupplyCost : null}
                                            />
                                        </td>
                                        <td data-label="تخفیف کالا (نور)">
                                            <MoneyCell
                                                value={discountOrZero(item.netItemDiscountInNoor)}
                                                subUnit="نور"
                                            />
                                        </td>
                                        <td data-label="سود ناخالص کالا (نور)" className={styles.mobileFullRow}>
                                            <MoneyCell
                                                value={item.profitInNoor}
                                                highlightSign
                                                missing={item.profitInNoor == null
                                                    ? 'قیمت خرید، نرخ نور یا سهم هدیه برای سود این کالا کامل نیست.'
                                                    : null}
                                            />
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
    const [fromDate, setFromDate] = useState('');
    const [toDate, setToDate] = useState('');
    const [summarySearch, setSummarySearch] = useState('');
    const [linesSearchInput, setLinesSearchInput] = useState('');
    const [linesFilter, setLinesFilter] = useState({ mode: 'none', value: '' });
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(20);
    const searchDebounceRef = useRef(null);
    const [expandedLineIds, setExpandedLineIds] = useState({});
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [forbidden, setForbidden] = useState(false);
    const [reportData, setReportData] = useState(null);

    const linesFilterMode = activeTab === 'lines' ? linesFilter.mode : 'none';
    const linesFilterValue = activeTab === 'lines' ? linesFilter.value : '';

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
        const fromUtc = localDateToUtcIso(fromDate, false);
        const toUtc = localDateToUtcIso(toDate, true);
        if (!fromUtc || !toUtc) {
            setLoading(false);
            setError('بازه تاریخ واردشده معتبر نیست.');
            setReportData(null);
            return;
        }
        if (Date.parse(toUtc) - Date.parse(fromUtc) > 370 * 24 * 60 * 60 * 1000) {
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

        params.set('FromUtc', fromUtc);
        params.set('ToUtc', toUtc);

        if (linesFilterValue) {
            if (linesFilterMode === 'exact') {
                params.set('ExternalProductId', linesFilterValue);
            } else if (linesFilterMode === 'search') {
                params.set('Search', linesFilterValue);
            }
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
    }, [activeTab, fromDate, hasAccess, linesFilter.mode, linesFilter.value, page, pageSize, toDate]);

    useEffect(() => () => {
        if (searchDebounceRef.current) {
            clearTimeout(searchDebounceRef.current);
        }
    }, []);

    useEffect(() => {
        const range = presetRange(DEFAULT_REPORT_PRESET);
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
        setReportData(null);
        setExpandedLineIds({});
        setLoading(true);
        setError('');
        setActiveTab(nextTab);
        setPage(1);
        if (nextTab === 'summary') {
            setSummarySearch('');
        }
    };

    const handleResetFilters = () => {
        if (searchDebounceRef.current) {
            clearTimeout(searchDebounceRef.current);
        }
        const range = presetRange(DEFAULT_REPORT_PRESET);
        setFromDate(range.fromDate);
        setToDate(range.toDate);
        setSummarySearch('');
        setLinesSearchInput('');
        setLinesFilter({ mode: 'none', value: '' });
        setPage(1);
    };

    const handleSearchInputChange = (e) => {
        const nextValue = e.target.value;
        if (activeTab === 'summary') {
            setSummarySearch(nextValue);
            return;
        }
        setLinesSearchInput(nextValue);
        if (searchDebounceRef.current) {
            clearTimeout(searchDebounceRef.current);
        }
        searchDebounceRef.current = setTimeout(() => {
            const trimmed = nextValue.trim();
            setLinesFilter(trimmed ? { mode: 'search', value: trimmed } : { mode: 'none', value: '' });
            setPage(1);
        }, 350);
    };

    const handleSearchSubmit = () => {
        if (activeTab === 'summary') return;
        if (searchDebounceRef.current) {
            clearTimeout(searchDebounceRef.current);
        }
        const trimmed = linesSearchInput.trim();
        setLinesFilter(trimmed ? { mode: 'search', value: trimmed } : { mode: 'none', value: '' });
        setPage(1);
    };

    const handleSearchClear = () => {
        if (searchDebounceRef.current) {
            clearTimeout(searchDebounceRef.current);
        }
        if (activeTab === 'summary') {
            setSummarySearch('');
            return;
        }
        setLinesSearchInput('');
        setLinesFilter({ mode: 'none', value: '' });
        setPage(1);
    };

    const handleSelectProduct = (productId) => {
        if (searchDebounceRef.current) {
            clearTimeout(searchDebounceRef.current);
        }
        setReportData(null);
        setExpandedLineIds({});
        setLoading(true);
        setError('');
        setActiveTab('lines');
        setLinesSearchInput(productId);
        setLinesFilter({ mode: 'exact', value: productId });
        setPage(1);
    };

    const toggleLineExpand = (rowKey) => {
        setExpandedLineIds((prev) => ({
            ...prev,
            [rowKey]: !prev[rowKey],
        }));
    };

    const items = useMemo(() => (Array.isArray(reportData?.items) ? reportData.items : []), [reportData]);
    const totalCount = typeof reportData?.totalCount === 'number' ? reportData.totalCount : null;
    const zeroShippingCount =
        typeof reportData?.summary?.physicalOrdersWithZeroShippingRevenueCount === 'number'
            ? reportData.summary.physicalOrdersWithZeroShippingRevenueCount
            : null;
    const totalPages = totalCount !== null ? Math.max(1, Math.ceil(totalCount / pageSize)) : 1;

    const orderHeaders = useMemo(
        () => [
            'سفارش',
            <TipHeader key="rate" title="نرخ نور (ریال)" hint="نرخ نور در زمان ثبت سفارش، به ریال برای هر نور" />,
            <TipHeader key="sales" title="جمع فروش (نور)" hint="فروش خالص کالا پس از لغو. نور هدیه داخل فروش است و فقط از سود کم می‌شود" />,
            <TipHeader key="cogs" title="بهای خرید (تومان)" hint="هزینه تأمین، ریال ذخیره‌شده تقسیم بر ده" />,
            <TipHeader key="item-discount" title="تخفیف کالا (نور)" hint="تخفیف مستقیم خود کالا، پس از لغو" />,
            <TipHeader key="coupon" title="کوپن (نور)" hint="کوپن سطح سفارش، پس از لغو. از فروش دوباره کم نمی‌شود" />,
            <TipHeader key="gift" title="هدیه (نور)" hint="نور هدیهٔ مصرف‌شده. از سود ناخالص کالا کم شده و درآمد حساب نمی‌شود" />,
            <TipHeader key="shipping" title="ارسال (نور)" hint="ارسال خالص دریافتی از مشتری، پس از برگشت. داخل سود کالا نیست" />,
            <TipHeader key="packaging" title="بسته‌بندی (نور)" hint="مبلغ بسته‌بندی دریافتی از مشتری. داخل سود کالا نیست" />,
            <TipHeader key="gross" title="سود ناخالص کالا (نور)" hint="فروش نور عادی پس از کسر هدیه، منهای بهای خرید با نرخ همین سفارش. ارسال و بسته‌بندی داخل آن نیست" />,
        ],
        [],
    );

    const lineHeaders = useMemo(
        () => [
            '#',
            'کالا / سفارش',
            <TipHeader key="rate" title="نرخ نور (ریال)" hint="نرخ نور در زمان ثبت سفارش، به ریال برای هر نور" />,
            <TipHeader key="qty" title="تعداد" hint="تعداد خالص پس از لغو" />,
            <TipHeader key="sales" title="جمع فروش (نور)" hint="فروش خالص این قلم. نور هدیه داخل فروش است و فقط از سود کم می‌شود" />,
            <TipHeader key="cogs" title="بهای خرید (تومان)" hint="هزینه تأمین همین قلم" />,
            <TipHeader key="item-discount" title="تخفیف کالا (نور)" hint="تخفیف کاتالوگ خود این کالا، نه کوپن" />,
            <TipHeader key="gross" title="سود ناخالص کالا (نور)" hint="فروش نور عادی پس از کسر هدیه، منهای بهای خرید با نرخ همین سفارش. ارسال و بسته‌بندی داخل آن نیست" />,
        ],
        [],
    );

    const productHeaders = useMemo(
        () => [
            <TipHeader key="product" title="کالا" hint="نام و شناسه کالا" />,
            <TipHeader key="rate" title="نرخ سفارش (ریال)" hint="نرخ نور در زمان ثبت سفارش، به ریال برای هر نور" />,
            <TipHeader key="qty" title="تعداد" hint="تعداد خالص فروش در این بازه" />,
            <TipHeader key="sales" title="جمع فروش (نور)" hint="فروش خالص این کالا. نور هدیه داخل فروش است و فقط از سود کم می‌شود" />,
            <TipHeader key="cogs" title="بهای خرید (تومان)" hint="هزینه تأمین ردیف‌های قابل محاسبه" />,
            <TipHeader key="item-discount" title="تخفیف کالا (نور)" hint="تخفیف مستقیم خود کالا. کوپن و هدیه اینجا نیستند" />,
            <TipHeader key="gross" title="سود ناخالص کالا (نور)" hint="جمع سود قلم‌هایی که قیمت خرید، نرخ و سهم هدیه دارند. هدیه کم شده و ارسال و بسته‌بندی داخل آن نیست" />,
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
    const searchValue = activeTab === 'summary' ? summarySearch : linesSearchInput;

    return (
        <div className={styles.root}>
            <div className={styles.infoBanner} role="note">
                <Info size={14} className={styles.infoBanner__icon} aria-hidden="true" />
                <span>
                    سود نمایش‌داده‌شده سود ناخالص کالاست: فروش نور عادی پس از کسر هدیه، منهای بهای خرید. هزینه ارسال و بسته‌بندی، از جمله هزینه واقعی پستکس، در این عدد نیست.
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

            <div className={styles.filtersBar}>
                <div className={styles.dateFilters}>
                    <div className={styles.dateField}>
                        <label htmlFor="sales-profit-from-date" className={styles.dateLabel}>از:</label>
                        <ShamsiDatePicker
                            id="sales-profit-from-date"
                            ariaLabel="از تاریخ"
                            value={fromDate}
                            align="start"
                            maxDate={toDate || undefined}
                            onChange={(nextDate) => {
                                setFromDate(nextDate);
                                setPage(1);
                            }}
                        />
                    </div>
                    <div className={styles.dateField}>
                        <label htmlFor="sales-profit-to-date" className={styles.dateLabel}>تا:</label>
                        <ShamsiDatePicker
                            id="sales-profit-to-date"
                            ariaLabel="تا تاریخ"
                            value={toDate}
                            align="end"
                            minDate={fromDate || undefined}
                            onChange={(nextDate) => {
                                setToDate(nextDate);
                                setPage(1);
                            }}
                        />
                    </div>
                </div>
                {(activeTab === 'lines' || activeTab === 'summary') && (
                    <AdminSearch
                        className={styles.toolbarSearch}
                        value={searchValue}
                        onChange={handleSearchInputChange}
                        onSubmit={handleSearchSubmit}
                        onClear={handleSearchClear}
                        placeholder="جستجو بر اساس شناسه یا نام کالا..."
                    />
                )}
                {activeTab !== 'summary' && (
                    <AdminSelect
                        className={styles.toolbarPageSize}
                        value={String(pageSize)}
                        options={PAGE_SIZE_OPTIONS}
                        ariaLabel="تعداد در صفحه"
                        onChange={(nextValue) => {
                            setPageSize(Number(nextValue) || 20);
                            setPage(1);
                        }}
                    />
                )}
                {activeTab !== 'summary' && (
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
                )}
                <AdminButton
                    variant="secondary"
                    size="sm"
                    icon={RotateCcw}
                    className={styles.resetFilterBtn}
                    onClick={handleResetFilters}
                >
                    بازنشانی
                </AdminButton>
            </div>

            {activeTab !== 'summary' && (
                <div className={styles.inlineStatsBar}>
                    <span className={styles.inlineStatChip}>
                        <span>{activeTab === 'orders' ? 'تعداد سفارش‌ها:' : 'تعداد ردیف‌های فروش:'}</span>
                        <strong>{totalCountFormatted ? totalCountFormatted.text : '—'}</strong>
                    </span>

                    {activeTab === 'orders' && (
                        <span
                            className={styles.inlineStatChip}
                            title="هزینه ارسال دریافتی از مشتری صفر بوده است"
                        >
                            <span>ارسال رایگان:</span>
                            <strong>{zeroShippingFormatted ? zeroShippingFormatted.text : '—'}</strong>
                        </span>
                    )}
                </div>
            )}

            {loading ? (
                <AdminSkeleton variant="rows" count={6} />
            ) : error ? (
                <AdminErrorState message={error} onRetry={() => fetchReport()} />
            ) : activeTab === 'summary' ? (
                <SummaryPanel
                    data={reportData}
                    headers={productHeaders}
                    searchText={summarySearch}
                    onSelectProduct={handleSelectProduct}
                />
            ) : items.length === 0 ? (
                <AdminEmptyState
                    title="گزارشی یافت نشد"
                    description="با فیلترهای انتخاب‌شده موردی برای نمایش وجود ندارد."
                />
            ) : (
                <div className={styles.tableWrap}>
                    <AdminTableContainer>
                        {activeTab === 'orders' ? (
                            <AdminTable headers={orderHeaders} className={styles.ordersTable}>
                                {items.map((item, index) => {
                                    const itemCountFa = formatFaNumber(item.itemCount);
                                    const netQtyFa = formatFaNumber(item.totalNetQuantity);
                                    const rowKey = item.cartId || `order-${index}`;
                                    const hasZeroShipping = item.hasPhysicalShipmentWithZeroShippingRevenue === true;

                                    return (
                                        <tr key={rowKey}>
                                            <td className={styles.mobileFullCell}>
                                                <div className={styles.orderCell}>
                                                    <div className={styles.orderHeader}>
                                                        <span className={styles.orderCode} title={item.cartId}>
                                                            {shortId(item.cartId)}
                                                        </span>
                                                        {item.isAdminFreeOrder === true && (
                                                            <span
                                                                className={styles.adminFreeBadge}
                                                                title="سفارش رایگان ثبت‌شده توسط ادمین"
                                                            >
                                                                رایگان ادمین
                                                            </span>
                                                        )}
                                                        {item.couponCode && (
                                                            <span
                                                                className={styles.couponBadge}
                                                                title={`کد تخفیف سفارش: ${item.couponCode}`}
                                                            >
                                                                <Ticket size={11} aria-hidden="true" />
                                                                <span>{item.couponCode}</span>
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className={styles.orderDate}>
                                                        {formatShamsiDate(item.purchasedAtUtc, true)}
                                                    </div>
                                                    <div
                                                        className={styles.orderSummaryMeta}
                                                        title="تعداد ردیف‌های کالا در سفارش و مجموع تعداد خالص پس از لغو"
                                                    >
                                                        <span>
                                                            {itemCountFa ? `${itemCountFa.text} قلم کالا` : '—'}
                                                        </span>
                                                        <span className={styles.orderMetaDot} aria-hidden="true">·</span>
                                                        <span>
                                                            {netQtyFa ? `جمع ${netQtyFa.text} عدد` : '—'}
                                                        </span>
                                                    </div>
                                                </div>
                                            </td>
                                            <td data-label="نرخ نور (ریال)">
                                                <RateCell rates={item.referenceRialPerNoorRates} />
                                            </td>
                                            <td data-label="جمع فروش (نور)">
                                                <MoneyCell value={item.netItemsSalesInNoor} />
                                            </td>
                                            <td data-label="بهای خرید (تومان)">
                                                <MoneyCell
                                                    value={tomanFromIrr(item.totalCogsInIrr)}
                                                    missing={missingHint(item.missingComponents, item.totalCogsInIrr == null ? MISSING_HINTS.SupplyCost : null)}
                                                />
                                            </td>
                                            <td data-label="تخفیف کالا (نور)">
                                                <MoneyCell
                                                    value={discountOrZero(item.netItemDiscountInNoor)}
                                                />
                                            </td>
                                            <td data-label="کوپن (نور)">
                                                <MoneyCell
                                                    value={discountOrZero(item.netCouponDiscountInNoor)}
                                                />
                                            </td>
                                            <td data-label="هدیه (نور)">
                                                <MoneyCell
                                                    value={item.netGiftConsumedInNoor}
                                                    missing={missingHint(item.missingComponents, item.netGiftConsumedInNoor == null ? MISSING_HINTS.GiftAllocation : null)}
                                                />
                                            </td>
                                            <td data-label="ارسال (نور)">
                                                <div className={styles.shippingCell}>
                                                    <MoneyCell value={item.netShippingRevenueInNoor} />
                                                    {hasZeroShipping && (
                                                        <span className={styles.freeShippingBadge} title="هزینه ارسال دریافتی از مشتری صفر بوده است">
                                                            ارسال رایگان
                                                        </span>
                                                    )}
                                                </div>
                                            </td>
                                            <td data-label="بسته‌بندی (نور)">
                                                <MoneyCell
                                                    value={item.packagingAmountInNoor}
                                                    missing={item.packagingAmountInNoor == null ? MISSING_HINTS.Packaging : null}
                                                />
                                            </td>
                                            <td data-label="سود ناخالص کالا (نور)" className={styles.mobileFullRow}>
                                                <MoneyCell
                                                    value={item.itemsProfitInNoor}
                                                    highlightSign
                                                    missing={item.itemsProfitInNoor == null
                                                        ? missingHint(item.missingComponents, 'سود این سفارش با داده‌های فعلی حساب نشده است.')
                                                        : null}
                                                />
                                            </td>
                                        </tr>
                                    );
                                })}
                            </AdminTable>
                        ) : (
                            <AdminTable headers={lineHeaders} className={styles.linesTable}>
                                {items.map((item, index) => {
                                    const rowNumber = formatFaNumber((page - 1) * pageSize + index + 1);
                                    const netQtyFa = formatFaNumber(item.netQuantity);
                                    const cancelledFa = formatFaNumber(item.cancelledQuantity);
                                    const rowKey = item.purchaseId || `line-${index}`;
                                    const isExpanded = Boolean(expandedLineIds[rowKey]);

                                    return (
                                        <Fragment key={rowKey}>
                                            <tr>
                                                <td data-label="ردیف" className={styles.rowIndexCell}>
                                                    {rowNumber ? rowNumber.text : '—'}
                                                </td>
                                                <td className={styles.mobileFullCell}>
                                                    <div className={styles.linePrimaryCell}>
                                                        <div className={styles.primaryCell}>
                                                            <span className={styles.primaryTitle} title={item.productTitle || undefined}>
                                                                {shorten(item.productTitle, 38)}
                                                            </span>
                                                        </div>
                                                        <button
                                                            type="button"
                                                            className={styles.expandBtn}
                                                            onClick={() => toggleLineExpand(rowKey)}
                                                            aria-expanded={isExpanded}
                                                            aria-label={isExpanded ? 'بستن جزئیات ردیف' : 'نمایش جزئیات ردیف'}
                                                            title={isExpanded ? 'بستن جزئیات' : 'مشاهده جزئیات کالا و سفارش'}
                                                        >
                                                            {isExpanded ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
                                                        </button>
                                                    </div>
                                                </td>
                                                <td data-label="نرخ نور (ریال)">
                                                    <RateCell rates={item.referenceRialPerNoor} />
                                                </td>
                                                <td data-label="تعداد">
                                                    <div className={styles.numCell}>
                                                        <span className={styles.numValue}>
                                                            {netQtyFa ? netQtyFa.text : '—'}
                                                        </span>
                                                    </div>
                                                </td>
                                                <td data-label="جمع فروش (نور)">
                                                    <MoneyCell value={item.netSalesInNoor} />
                                                </td>
                                                <td data-label="بهای خرید (تومان)">
                                                    <MoneyCell
                                                        value={tomanFromIrr(item.cogsInIrr)}
                                                        missing={item.cogsInIrr == null ? MISSING_HINTS.SupplyCost : null}
                                                    />
                                                </td>
                                                <td data-label="تخفیف کالا (نور)">
                                                    <MoneyCell
                                                        value={discountOrZero(item.netItemDiscountInNoor)}
                                                    />
                                                </td>
                                                <td data-label="سود ناخالص کالا (نور)" className={styles.mobileFullRow}>
                                                    <MoneyCell
                                                        value={item.productProfitInNoor}
                                                        highlightSign
                                                        missing={item.productProfitInNoor == null
                                                            ? missingHint(item.missingComponents, 'قیمت خرید، نرخ نور یا سهم هدیه این قلم کامل نیست.')
                                                            : null}
                                                    />
                                                </td>
                                            </tr>
                                            {isExpanded && (
                                                <tr className={styles.expandedRow}>
                                                    <td colSpan={lineHeaders.length}>
                                                        <div className={styles.expandedGrid}>
                                                            <div className={styles.expandedField}>
                                                                <span className={styles.expandedField__label}>شناسه کالا</span>
                                                                <strong className={styles.expandedField__mono} title={item.externalProductId || undefined}>
                                                                    {item.externalProductId || '—'}
                                                                </strong>
                                                            </div>
                                                            <div className={styles.expandedField}>
                                                                <span className={styles.expandedField__label}>کد سفارش</span>
                                                                <strong className={styles.expandedField__mono} title={item.cartId || undefined}>
                                                                    {shortId(item.cartId)}
                                                                </strong>
                                                            </div>
                                                            <div className={styles.expandedField}>
                                                                <span className={styles.expandedField__label}>تاریخ و زمان</span>
                                                                <strong className={styles.expandedField__value}>
                                                                    {formatShamsiDate(item.purchasedAtUtc, true)}
                                                                </strong>
                                                            </div>
                                                            {item.cancelledQuantity > 0 && (
                                                                <div className={styles.expandedField}>
                                                                    <span className={styles.expandedField__label}>لغوشده</span>
                                                                    <strong className={styles.expandedField__value}>
                                                                        {cancelledFa ? `${cancelledFa.text} عدد` : '—'}
                                                                    </strong>
                                                                </div>
                                                            )}
                                                            <div className={styles.expandedField}>
                                                                <span className={styles.expandedField__label}>هزینه ارسال</span>
                                                                <strong className={styles.expandedField__value}>
                                                                    {formatFaNumber(item.cartNetShippingRevenueInNoor)?.text || '۰'} نور
                                                                </strong>
                                                            </div>
                                                            <div className={styles.expandedField}>
                                                                <span className={styles.expandedField__label}>هزینه بسته بندی</span>
                                                                <strong className={styles.expandedField__value}>
                                                                    {item.cartPackagingAmountInNoor == null
                                                                        ? 'ثبت نشده'
                                                                        : `${formatFaNumber(item.cartPackagingAmountInNoor)?.text || '۰'} نور`}
                                                                    <MissingMark hint={item.cartPackagingAmountInNoor == null ? MISSING_HINTS.Packaging : null} />
                                                                </strong>
                                                            </div>
                                                        </div>
                                                    </td>
                                                </tr>
                                            )}
                                        </Fragment>
                                    );
                                })}
                            </AdminTable>
                        )}
                    </AdminTableContainer>

                </div>
            )}
        </div>
    );
}
