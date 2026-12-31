'use client';

/**
 * @file src/components/admin/Orders/Settlements/CourseOrderSettlements.jsx
 * @description تسویهٔ سفارش‌های بای‌مانی (I11-S): دورهٔ جاری، بستن دوره با تأیید، آرشیو و سفارش‌های هر دوره.
 *
 * تسویه فقط برچسب گزارشی است و هیچ نوری جابه‌جا نمی‌کند. همهٔ فراخوانی‌ها از route سروری Next است (BND-07).
 * previewToken همان مقدار آخرین پیش‌نمایشی است که ادمین دیده و عیناً فرستاده می‌شود.
 * پس از هر 409 پیام فارسی بای‌مانی نمایش داده و پیش‌نمایش دوباره گرفته می‌شود.
 * نام خریدار و ادمین را route سروری از استرپی اضافه می‌کند؛ جزئیات زندهٔ سفارش با کلیک روی ردیف باز می‌شود.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
    AlertTriangle,
    Archive,
    ArrowRight,
    Bookmark,
    CheckCircle2,
    ChevronDown,
    ChevronLeft,
    Gift,
    Lock,
    PackageCheck,
    RotateCcw,
    Scale,
    X,
} from 'lucide-react';
import { usePermissions } from '@/context/PermissionsContext';
import { ADMIN_PERMISSIONS } from '@/config/adminPermissions';
import { AdminPagination, AdminTableContainer } from '../../Shared/AdminTable';
import { AdminToastViewport, useAdminToast } from '../../Shared/AdminToast';
import AdminForbidden from '../../Shared/AdminForbidden';
import AdminPage from '../../Shared/AdminPage';
import AdminPageHeader from '../../Shared/AdminPageHeader';
import AdminButton from '../../Shared/AdminButton';
import OrderDrawer from '../OrderDrawer/OrderDrawer';
import styles from './CourseOrderSettlements.module.scss';

const BASE = '/api/admin/order-settlements';
const PAGE_SIZE = 20;
const TITLE_MAX = 200;
const NOTE_MAX = 1000;
const TZ = 'Asia/Tehran';

const fa = (n) => Number(n ?? 0).toLocaleString('fa-IR', { maximumFractionDigits: 2 });

/** همان شمارهٔ کوتاهی که صفحهٔ سفارش‌ها نشان می‌دهد (۸ نویسهٔ اول شناسه). */
export const shortOrderNumber = (orderId) => String(orderId || '').split(':').pop().slice(0, 8).toUpperCase();

/** تاریخ و سپس ساعت، در دو بخش جدا تا جهت‌نمایی متن ترتیبشان را به‌هم نزند. */
export function DateTime({ utc }) {
    if (!utc) return <span className={styles.muted}>—</span>;
    const d = new Date(utc);
    if (Number.isNaN(d.getTime())) return <span className={styles.muted}>—</span>;
    const date = d.toLocaleDateString('fa-IR', { timeZone: TZ, year: 'numeric', month: 'long', day: 'numeric' });
    const time = d.toLocaleTimeString('fa-IR', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false });
    return (
        <span className={styles.dateTime}>
            <span>{date}</span>
            <span className={styles.dateTime__time}>ساعت {time}</span>
        </span>
    );
}

async function getJson(url, init) {
    try {
        const res = await fetch(url, init);
        const json = await res.json().catch(() => ({}));
        if (res.ok && json?.success) return { ok: true, data: json.data };
        return { ok: false, status: res.status, code: json?.code, error: json?.error || 'دریافت اطلاعات ناموفق بود.' };
    } catch {
        return { ok: false, status: 0, error: 'خطا در ارتباط با سرور.' };
    }
}

export function NoorTotals({ regular, gift, total, compact = false }) {
    const cls = `${styles.totals} ${compact ? styles['totals--compact'] : ''}`;
    return (
        <dl className={cls}>
            <div className={`${styles.totals__item} ${styles['totals__item--regular']}`}>
                <dt>
                    <span className={styles.totals__dot} aria-hidden="true" />
                    نور عادی
                </dt>
                <dd>{fa(regular)} <small>نور</small></dd>
            </div>
            <div className={`${styles.totals__item} ${styles['totals__item--gift']}`}>
                <dt>
                    <span className={styles.totals__dot} aria-hidden="true" />
                    نور هدیه
                </dt>
                <dd>{fa(gift)} <small>نور</small></dd>
            </div>
            <div className={`${styles.totals__item} ${styles['totals__item--total']}`}>
                <dt>
                    <span className={styles.totals__dot} aria-hidden="true" />
                    جمع کل
                </dt>
                <dd>{fa(total)} <small>نور</small></dd>
            </div>
        </dl>
    );
}

const NOTES = [
    { icon: PackageCheck, text: 'فقط سفارش‌های پرداخت‌شده‌ای که همهٔ کالاهایشان ارسال شده' },
    { icon: Bookmark, text: 'بستن دوره فقط ثبت گزارش است؛ نوری جابه‌جا نمی‌شود' },
    { icon: Gift, text: 'نور هدیه پشتوانهٔ ریالی ندارد؛ مبنای انتقال دستی را خودتان انتخاب کنید' },
];

function SettlementNotes() {
    return (
        <ul className={styles.notes} aria-label="نکته‌های تسویه">
            {NOTES.map(({ icon: Icon, text }) => (
                <li key={text} className={styles.notes__item}>
                    <Icon size={14} className={styles.notes__icon} aria-hidden="true" />
                    <span>{text}</span>
                </li>
            ))}
        </ul>
    );
}

function Pager({ page, pageSize, totalCount, onPage }) {
    const totalPages = Math.max(1, Math.ceil((totalCount || 0) / pageSize));
    return <AdminPagination currentPage={page} totalPages={totalPages} onPageChange={onPage} />;
}

function Buyer({ order }) {
    return (
        <span className={styles.buyer}>
            <span className={styles.buyer__name}>{order.buyerName || 'نام ثبت نشده'}</span>
            {order.buyerPhone && <span className={styles.buyer__phone} dir="ltr">{order.buyerPhone}</span>}
        </span>
    );
}

function SkeletonTable({ rows = 5 }) {
    return (
        <AdminTableContainer>
            <div className={styles.tableHost}>
                <table className={styles.table} aria-busy="true" aria-label="در حال بارگذاری سفارش‌ها">
                    <thead>
                        <tr>
                            <th>شماره</th>
                            <th>خریدار</th>
                            <th>تاریخ سفارش</th>
                            <th>نور عادی</th>
                            <th>نور هدیه</th>
                            <th>جمع کل</th>
                            <th aria-label="جزئیات" />
                        </tr>
                    </thead>
                    <tbody>
                        {Array.from({ length: rows }, (_, i) => (
                            <tr key={i} className={styles.skeletonRow} aria-hidden="true">
                                {Array.from({ length: 7 }, (__, j) => (
                                    <td key={j}><span /></td>
                                ))}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </AdminTableContainer>
    );
}

function SkeletonPeriods({ count = 3 }) {
    return (
        <div className={styles.periods} aria-busy="true" aria-label="در حال بارگذاری آرشیو دوره‌ها">
            {Array.from({ length: count }, (_, i) => (
                <div key={i} className={styles.skeletonPeriod} aria-hidden="true">
                    <span className={styles.skeletonPeriod__title} />
                    <span className={styles.skeletonPeriod__bar} />
                </div>
            ))}
        </div>
    );
}

function ErrorBox({ message, onRetry }) {
    return (
        <div className={styles.errorBox} role="alert">
            <AlertTriangle size={22} aria-hidden="true" />
            <p>{message}</p>
            {onRetry && (
                <button type="button" className={styles.ghostBtn} onClick={onRetry}>
                    <RotateCcw size={14} aria-hidden="true" />
                    تلاش دوباره
                </button>
            )}
        </div>
    );
}

function OrdersTable({ items, onToast }) {
    const [openOrder, setOpenOrder] = useState(null);
    const selectedRowRef = useRef(null);

    const closeDrawer = useCallback(() => {
        setOpenOrder(null);
        requestAnimationFrame(() => selectedRowRef.current?.focus());
    }, []);

    if (!items?.length) {
        return (
            <div className={styles.empty}>
                <Archive size={26} aria-hidden="true" />
                <p>سفارشی در این فهرست وجود ندارد.</p>
            </div>
        );
    }

    return (
        <>
            {openOrder && (
                <OrderDrawer
                    order={{
                        orderId: openOrder.orderId,
                        buyerName: openOrder.buyerName,
                        buyerPhone: openOrder.buyerPhone,
                    }}
                    onClose={closeDrawer}
                    onToast={onToast}
                />
            )}
            <AdminTableContainer>
                <div className={styles.tableHost}>
                    <table className={styles.table}>
                        <thead>
                            <tr>
                                <th>شماره</th>
                                <th>خریدار</th>
                                <th>تاریخ سفارش</th>
                                <th>نور عادی</th>
                                <th>نور هدیه</th>
                                <th>جمع کل</th>
                                <th aria-label="جزئیات" />
                            </tr>
                        </thead>
                        <tbody>
                            {items.map((o) => {
                                const open = openOrder?.orderId === o.orderId;
                                const hasGift = Number(o.giftNetAmountInNoor ?? 0) > 0;
                                return (
                                    <tr
                                        key={o.orderId}
                                        className={`${styles.row} ${open ? styles['row--selected'] : ''}`}
                                        tabIndex={0}
                                        ref={open ? selectedRowRef : undefined}
                                        aria-haspopup="dialog"
                                        aria-current={open || undefined}
                                        aria-label={`جزئیات سفارش ${shortOrderNumber(o.orderId)}`}
                                        title="نمایش جزئیات سفارش"
                                        onClick={(e) => {
                                            selectedRowRef.current = e.currentTarget;
                                            setOpenOrder(o);
                                        }}
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter' || e.key === ' ') {
                                                e.preventDefault();
                                                selectedRowRef.current = e.currentTarget;
                                                setOpenOrder(o);
                                            }
                                        }}
                                    >
                                        <td data-label="شماره">
                                            <span className={styles.orderNo} dir="ltr">
                                                #{shortOrderNumber(o.orderId)}
                                            </span>
                                        </td>
                                        <td className={styles.mobileFullCell}><Buyer order={o} /></td>
                                        <td data-label="تاریخ سفارش" className={styles.mobileFullRow}><DateTime utc={o.orderCreatedAtUtc} /></td>
                                        <td data-label="نور عادی">
                                            <span className={styles.amount}>
                                                {fa(o.regularNetAmountInNoor)} <small>نور</small>
                                            </span>
                                        </td>
                                        <td data-label="نور هدیه">
                                            <span className={`${styles.amount} ${hasGift ? '' : styles['amount--zero']}`}>
                                                {fa(o.giftNetAmountInNoor)} <small>نور</small>
                                            </span>
                                        </td>
                                        <td data-label="جمع کل">
                                            <span className={`${styles.amount} ${styles['amount--total']}`}>
                                                {fa(o.netAmountInNoor)} <small>نور</small>
                                            </span>
                                        </td>
                                        <td className={`${styles.chevronCell} ${styles.mobileHideCell}`}>
                                            <ChevronLeft size={18} aria-hidden="true" />
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            </AdminTableContainer>
        </>
    );
}

function PeriodOrders({ periodId, onToast }) {
    const [state, setState] = useState({ loading: true });

    const load = useCallback(async (page) => {
        setState((prev) => ({ ...prev, loading: true, error: null }));
        const r = await getJson(`${BASE}/${encodeURIComponent(periodId)}/orders?page=${page}&pageSize=${PAGE_SIZE}`);
        setState(r.ok ? { loading: false, data: r.data } : { loading: false, error: { status: r.status, error: r.error } });
    }, [periodId]);

    useEffect(() => {
        load(1);
    }, [load]);

    if (state.error?.status === 403) {
        return <AdminForbidden description={state.error.error} />;
    }
    if (state.error) {
        return <ErrorBox message={state.error.error} onRetry={() => load(1)} />;
    }
    if (state.loading && !state.data) {
        return <SkeletonTable rows={3} />;
    }
    return (
        <>
            <OrdersTable items={state.data?.items} onToast={onToast} />
            <Pager
                page={state.data?.page || 1}
                pageSize={state.data?.pageSize || PAGE_SIZE}
                totalCount={state.data?.totalCount}
                onPage={load}
            />
        </>
    );
}

function CloseDialog({ preview, onCancel, onConfirm, busy, error }) {
    const [title, setTitle] = useState('');
    const [note, setNote] = useState('');

    useEffect(() => {
        const prevOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';

        const onKeyDown = (e) => {
            if (e.key === 'Escape' && !busy) onCancel();
        };
        window.addEventListener('keydown', onKeyDown);

        return () => {
            document.body.style.overflow = prevOverflow;
            window.removeEventListener('keydown', onKeyDown);
        };
    }, [busy, onCancel]);

    return (
        <div
            className={styles.modalBackdrop}
            onClick={() => {
                if (!busy) onCancel();
            }}
        >
            <div
                className={styles.modal}
                role="dialog"
                aria-modal="true"
                aria-labelledby="settle-close-title"
                onClick={(e) => e.stopPropagation()}
            >
                <div className={styles.modal__header}>
                    <h3 className={styles.modal__title} id="settle-close-title">بستن دورهٔ تسویه</h3>
                    <button
                        type="button"
                        className={styles.iconBtn}
                        onClick={onCancel}
                        disabled={busy}
                        aria-label="بستن پنجره"
                    >
                        <X size={18} aria-hidden="true" />
                    </button>
                </div>

                <p className={styles.modal__description}>
                    <strong>{fa(preview.orderCount)} سفارش</strong> در این دوره ثبت می‌شود. پس از بستن، دوره ویرایش یا حذف
                    نمی‌شود و هیچ نوری جابه‌جا نمی‌شود.
                </p>

                <NoorTotals
                    compact
                    regular={preview.totalRegularNetAmountInNoor}
                    gift={preview.totalGiftNetAmountInNoor}
                    total={preview.totalNetAmountInNoor}
                />

                <div className={styles.field}>
                    <label className={styles.field__label} htmlFor="settle-title">عنوان (اختیاری)</label>
                    <input
                        id="settle-title"
                        className={styles.field__input}
                        value={title}
                        maxLength={TITLE_MAX}
                        placeholder="مثلاً تسویهٔ آبان"
                        disabled={busy}
                        onChange={(e) => setTitle(e.target.value)}
                    />
                </div>

                <div className={styles.field}>
                    <label className={styles.field__label} htmlFor="settle-note">یادداشت (اختیاری)</label>
                    <textarea
                        id="settle-note"
                        className={styles.field__textarea}
                        value={note}
                        maxLength={NOTE_MAX}
                        rows={3}
                        placeholder="مثلاً مبنای انتقال نور هدیه"
                        disabled={busy}
                        onChange={(e) => setNote(e.target.value)}
                    />
                </div>

                {error && (
                    <p className={styles.inlineError} role="alert">
                        <AlertTriangle size={15} aria-hidden="true" />
                        <span>{error}</span>
                    </p>
                )}

                <div className={styles.modal__actions}>
                    <button type="button" className={styles.ghostBtn} onClick={onCancel} disabled={busy}>
                        انصراف
                    </button>
                    <button
                        type="button"
                        className={styles.primaryBtn}
                        onClick={() => onConfirm({ title, note })}
                        disabled={busy}
                    >
                        {busy ? 'در حال بستن…' : 'تأیید و بستن دوره'}
                    </button>
                </div>
            </div>
        </div>
    );
}

function PeriodCard({ period, open, onToggle, onToast }) {
    return (
        <article className={`${styles.period} ${open ? styles['period--open'] : ''}`}>
            <button
                type="button"
                className={styles.period__head}
                aria-expanded={open}
                onClick={onToggle}
            >
                <span className={styles.period__icon} aria-hidden="true">
                    <Lock size={15} />
                </span>
                <span className={styles.period__info}>
                    <span className={styles.period__title}>{period.title || 'دورهٔ بدون عنوان'}</span>
                    <span className={styles.period__meta}>
                        بسته‌شده در <DateTime utc={period.closedAtUtc} /> توسط{' '}
                        <strong>{period.closedByName || 'ادمین نامشخص'}</strong>
                    </span>
                </span>
                <span className={styles.period__count}>{fa(period.orderCount)} سفارش</span>
                <ChevronDown
                    size={18}
                    className={`${styles.period__chevron} ${open ? styles['period__chevron--open'] : ''}`}
                    aria-hidden="true"
                />
            </button>

            <div className={styles.period__body}>
                <NoorTotals
                    compact
                    regular={period.totalRegularNetAmountInNoor}
                    gift={period.totalGiftNetAmountInNoor}
                    total={period.totalNetAmountInNoor}
                />
                {period.note && <p className={styles.period__note}>{period.note}</p>}
            </div>

            {open && (
                <div className={styles.period__orders}>
                    <PeriodOrders periodId={period.periodId} onToast={onToast} />
                </div>
            )}
        </article>
    );
}

export default function CourseOrderSettlements() {
    const { hasPermission } = usePermissions();
    const canSettle = hasPermission(ADMIN_PERMISSIONS.PURCHASES_SETTLE);
    const { toasts, toast, dismiss } = useAdminToast();

    const [activeTab, setActiveTab] = useState('current');
    const [preview, setPreview] = useState(null);
    const [previewError, setPreviewError] = useState(null);
    const [periods, setPeriods] = useState(null);
    const [periodsError, setPeriodsError] = useState(null);
    const [openPeriodId, setOpenPeriodId] = useState(null);
    const [dialogOpen, setDialogOpen] = useState(false);
    const [closing, setClosing] = useState(false);
    const [closeError, setCloseError] = useState(null);
    const [conflictNotice, setConflictNotice] = useState(null);

    const loadPreview = useCallback(async (page = 1) => {
        const r = await getJson(`${BASE}/preview?page=${page}&pageSize=${PAGE_SIZE}`);
        if (r.ok) {
            setPreview(r.data);
            setPreviewError(null);
        } else {
            setPreviewError({ status: r.status, error: r.error });
        }
    }, []);

    const loadPeriods = useCallback(async (page = 1) => {
        const r = await getJson(`${BASE}?page=${page}&pageSize=${PAGE_SIZE}`);
        if (r.ok) {
            setPeriods(r.data);
            setPeriodsError(null);
        } else {
            setPeriodsError({ status: r.status, error: r.error });
        }
    }, []);

    useEffect(() => {
        loadPreview(1);
        loadPeriods(1);
    }, [loadPreview, loadPeriods]);

    const closePeriod = async ({ title, note }) => {
        if (closing || !preview) return;
        setClosing(true);
        setCloseError(null);
        const r = await getJson(BASE, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title, note, previewToken: preview.previewToken }),
        });
        setClosing(false);
        if (r.ok) {
            setDialogOpen(false);
            setConflictNotice(null);
            toast(`دورهٔ تسویه با ${fa(r.data?.orderCount)} سفارش بسته شد.`, 'success');
            await Promise.all([loadPreview(1), loadPeriods(1)]);
            return;
        }
        if (r.status === 409) {
            // فهرست تغییر کرده یا ادمین دیگری بسته؛ پیش‌نمایش تازه را باید دوباره تأیید کند.
            setDialogOpen(false);
            setConflictNotice(r.error);
            await Promise.all([loadPreview(1), loadPeriods(1)]);
            return;
        }
        setCloseError(r.error);
    };

    const orderCount = preview?.orderCount ?? 0;
    const archiveCount = periods?.totalCount ?? periods?.items?.length ?? 0;

    return (
        <AdminPage variant="list">
            <AdminPageHeader
                icon={Scale}
                title="تسویه دوره مالی"
                subtitle="گزارش دوره‌ای سفارش‌های پرداخت‌شده و ارسال‌شدهٔ سامانه مالی"
                backHref="/admin/orders"
                backLabel="بازگشت به سفارش‌ها"
                actions={
                    canSettle && preview && (
                        <AdminButton
                            variant="success"
                            disabled={orderCount === 0}
                            title={orderCount === 0 ? 'سفارش تسویه‌نشده‌ای نیست' : undefined}
                            onClick={() => {
                                setCloseError(null);
                                setConflictNotice(null);
                                setDialogOpen(true);
                            }}
                        >
                            بستن دوره
                        </AdminButton>
                    )
                }
            />

            {conflictNotice && (
                <div className={styles.alertLine} role="status">
                    <span className={`${styles.alertChip} ${styles['alertChip--error']}`}>
                        <AlertTriangle size={14} aria-hidden="true" />
                        <span>{conflictNotice}</span>
                        <button
                            type="button"
                            className={styles.alertChip__close}
                            onClick={() => setConflictNotice(null)}
                            aria-label="بستن پیام"
                        >
                            <X size={14} aria-hidden="true" />
                        </button>
                    </span>
                </div>
            )}

            <div className={styles.toolbar}>
                <nav className={styles.tabs} role="tablist" aria-label="بخش‌های تسویه">
                    <button
                        id="tab-current"
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'current'}
                        aria-controls="panel-current"
                        className={`${styles.tab} ${activeTab === 'current' ? styles['tab--active'] : ''}`}
                        onClick={() => setActiveTab('current')}
                    >
                        دورهٔ جاری
                        {preview && (
                            <span className={styles.tab__count}>{fa(orderCount)}</span>
                        )}
                    </button>
                    <button
                        id="tab-archive"
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'archive'}
                        aria-controls="panel-archive"
                        className={`${styles.tab} ${activeTab === 'archive' ? styles['tab--active'] : ''}`}
                        onClick={() => setActiveTab('archive')}
                    >
                        آرشیو دوره‌ها
                        {periods && (
                            <span className={styles.tab__count}>{fa(archiveCount)}</span>
                        )}
                    </button>
                </nav>
            </div>

            {activeTab === 'current' && (
                <section
                    id="panel-current"
                    role="tabpanel"
                    aria-labelledby="tab-current"
                    className={styles.panel}
                >
                    {previewError?.status === 403 ? (
                        <AdminForbidden description={previewError.error} />
                    ) : previewError ? (
                        <ErrorBox message={previewError.error} onRetry={() => loadPreview(1)} />
                    ) : !preview ? (
                        <SkeletonTable rows={5} />
                    ) : (
                        <>
                            <div className={styles.summaryBar}>
                                <NoorTotals
                                    regular={preview.totalRegularNetAmountInNoor}
                                    gift={preview.totalGiftNetAmountInNoor}
                                    total={preview.totalNetAmountInNoor}
                                />
                                <span className={styles.resultCount}>
                                    {fa(orderCount)} سفارش تسویه‌نشده
                                </span>
                            </div>

                            <SettlementNotes />

                            {!preview.orders?.items?.length ? (
                                <div className={`${styles.empty} ${styles['empty--ok']}`}>
                                    <CheckCircle2 size={28} aria-hidden="true" />
                                    <p>همهٔ سفارش‌های ارسال‌شده تسویه شده‌اند؛ سفارش تسویه‌نشده‌ای نیست.</p>
                                </div>
                            ) : (
                                <>
                                    <OrdersTable items={preview.orders.items} onToast={toast} />
                                    <Pager
                                        page={preview.orders?.page || 1}
                                        pageSize={preview.orders?.pageSize || PAGE_SIZE}
                                        totalCount={preview.orders?.totalCount}
                                        onPage={loadPreview}
                                    />
                                </>
                            )}
                        </>
                    )}
                </section>
            )}

            {activeTab === 'archive' && (
                <section
                    id="panel-archive"
                    role="tabpanel"
                    aria-labelledby="tab-archive"
                    className={styles.panel}
                >
                    <div className={styles.context}>
                        <span className={styles.hint}>دوره‌های بسته‌شده قابل ویرایش یا حذف نیستند.</span>
                        {periods && !periodsError && (
                            <span className={styles.resultCount}>{fa(archiveCount)} دوره</span>
                        )}
                    </div>

                    {periodsError?.status === 403 ? (
                        <AdminForbidden description={periodsError.error} />
                    ) : periodsError ? (
                        <ErrorBox message={periodsError.error} onRetry={() => loadPeriods(1)} />
                    ) : !periods ? (
                        <SkeletonPeriods count={3} />
                    ) : !periods.items?.length ? (
                        <div className={styles.empty}>
                            <Archive size={28} aria-hidden="true" />
                            <p>هنوز دورهٔ تسویه‌ای بسته نشده است.</p>
                        </div>
                    ) : (
                        <>
                            <div className={styles.periods}>
                                {periods.items.map((p) => (
                                    <PeriodCard
                                        key={p.periodId}
                                        period={p}
                                        open={openPeriodId === p.periodId}
                                        onToggle={() => setOpenPeriodId(openPeriodId === p.periodId ? null : p.periodId)}
                                        onToast={toast}
                                    />
                                ))}
                            </div>
                            <Pager
                                page={periods.page || 1}
                                pageSize={periods.pageSize || PAGE_SIZE}
                                totalCount={periods.totalCount}
                                onPage={loadPeriods}
                            />
                        </>
                    )}
                </section>
            )}

            {dialogOpen && preview && (
                <CloseDialog
                    preview={preview}
                    busy={closing}
                    error={closeError}
                    onCancel={() => setDialogOpen(false)}
                    onConfirm={closePeriod}
                />
            )}

            <AdminToastViewport toasts={toasts} onDismiss={dismiss} />
        </AdminPage>
    );
}
