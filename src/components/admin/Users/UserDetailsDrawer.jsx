'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, Check, CheckCircle2, ChevronDown, ChevronUp, Copy, X, XCircle } from 'lucide-react';
import styles from './Users.module.scss';
import shared from '../Shared/AdminShared.module.scss';
import UserCommentItem from './UserCommentItem';
import AdminBadge from '../Shared/AdminBadge';
import AdminButton from '../Shared/AdminButton';
import AdminSelect from '../Shared/AdminSelect';

import { fetchUserDetails } from '@/lib/client/admin/usersClient';
import { getAdminUserLedgerTransactions } from '@/lib/admin/adminUsersApi';
import { formatPersianDateSafe } from '@/lib/admin/formatPersianDate';
import { getFinancialStatusConfig } from '@/lib/admin/orderTracking';

const formatNumber = (val) => new Intl.NumberFormat('fa-IR').format(Number(val) || 0);

const LEDGER_PAGE_SIZE = 20;

const LEDGER_DIRECTIONS = [
    { value: '', label: 'همه' },
    { value: 'Credit', label: 'ورودی' },
    { value: 'Debit', label: 'خروجی' },
];

const LEDGER_TYPES = [
    { value: '', label: 'همه' },
    { value: 'TopUp', label: 'شارژ' },
    { value: 'Purchase', label: 'خرید' },
    { value: 'Refund', label: 'بازگشت وجه' },
    { value: 'AdminGrant', label: 'هدیه ادمین' },
    { value: 'WelcomeGift', label: 'هدیه ورود' },
    { value: 'Withdrawal', label: 'خروج نور' },
    { value: 'WithdrawalReversal', label: 'برگشت خروج' },
];

const PAYMENT_METHOD_BADGES = {
    Gateway: 'درگاه',
    CardToCard: 'کارت‌به‌کارت',
};

const HIDDEN_BYEMONEY_STATUSES = new Set(['Failed', 'Expired', 'Preparing']);

const HIDDEN_LEGACY_STATUS_TOKENS = new Set([
    'canceled',
    'cancelled',
    'failed',
    'expired',
    'لغو شده',
    'لغوشده',
    'ناموفق',
    'پرداخت ناموفق',
    'منقضی',
    'منقضی شده',
    'منقضی‌شده',
]);

function isHiddenLegacyOrder(order) {
    const orderStatus = String(order?.orderStatus || '').trim().toLowerCase();
    const paymentStatus = String(order?.paymentStatus || '').trim().toLowerCase();
    return HIDDEN_LEGACY_STATUS_TOKENS.has(orderStatus) || HIDDEN_LEGACY_STATUS_TOKENS.has(paymentStatus);
}

function groupEnrolledChapters(chapters = []) {
    const groups = new Map();
    for (const ch of chapters) {
        const courseTitle = ch.courseTitle || 'سایر فصل‌ها';
        if (!groups.has(courseTitle)) {
            groups.set(courseTitle, []);
        }
        groups.get(courseTitle).push(ch);
    }
    return Array.from(groups.entries()).map(([courseTitle, items]) => ({
        courseTitle,
        chapters: items,
    }));
}

function useCopyFeedback() {
    const [copiedKey, setCopiedKey] = useState('');
    const copyTimer = useRef(null);

    useEffect(() => () => window.clearTimeout(copyTimer.current), []);

    const copyText = async (key, value) => {
        if (!navigator?.clipboard?.writeText || !value) return;
        try {
            await navigator.clipboard.writeText(String(value));
            setCopiedKey(key);
            window.clearTimeout(copyTimer.current);
            copyTimer.current = window.setTimeout(() => {
                setCopiedKey((current) => (current === key ? '' : current));
            }, 1500);
        } catch {
            setCopiedKey('');
        }
    };

    return { copiedKey, copyText };
}

function formatLedgerNoor(value) {
    return Math.abs(Number(value) || 0).toLocaleString('fa-IR', { maximumFractionDigits: 4 });
}

function formatLedgerWhen(value) {
    if (typeof value === 'string' && value && !/([zZ]|[+-]\d{2}:?\d{2})$/.test(value)) {
        return formatPersianDateSafe(`${value}Z`, { dateStyle: 'medium', timeStyle: 'short' });
    }
    return formatPersianDateSafe(value, { dateStyle: 'medium', timeStyle: 'short' });
}

function ledgerTypeLabel(type) {
    return LEDGER_TYPES.find((option) => option.value === type)?.label || 'تراکنش';
}

function shortReference(value) {
    const raw = String(value);
    const tail = raw.includes(':') ? raw.split(':').pop() : raw;
    return tail.replace(/-/g, '').slice(0, 8).toUpperCase();
}

function UserLedgerTab({ userExternalId }) {
    const [direction, setDirection] = useState('');
    const [type, setType] = useState('');
    const [page, setPage] = useState(1);
    const [items, setItems] = useState([]);
    const [totalCount, setTotalCount] = useState(0);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const { copiedKey, copyText } = useCopyFeedback();

    useEffect(() => {
        const controller = new AbortController();
        let active = true;

        async function load() {
            if (!userExternalId) {
                setItems([]);
                setTotalCount(0);
                setLoading(false);
                setError('شناسهٔ کاربر برای گردش نور موجود نیست.');
                return;
            }

            setLoading(true);
            setError('');
            try {
                const result = await getAdminUserLedgerTransactions({
                    userExternalId,
                    type: type || undefined,
                    direction: direction || undefined,
                    page,
                    pageSize: LEDGER_PAGE_SIZE,
                    signal: controller.signal,
                });
                if (!active) return;
                if (result.success) {
                    setItems(result.items);
                    setTotalCount(result.totalCount);
                } else {
                    setItems([]);
                    setTotalCount(0);
                    setError(result.error || 'دریافت گردش نور ناموفق بود.');
                }
            } catch (err) {
                if (err?.name === 'AbortError' || !active) return;
                setItems([]);
                setTotalCount(0);
                setError('دریافت گردش نور ناموفق بود.');
            } finally {
                if (active) setLoading(false);
            }
        }

        load();
        return () => {
            active = false;
            controller.abort();
        };
    }, [userExternalId, type, direction, page]);

    const changeDirection = (value) => {
        setDirection(value);
        setPage(1);
    };

    const changeType = (value) => {
        setType(value);
        setPage(1);
    };

    const totalPages = Math.max(1, Math.ceil(totalCount / LEDGER_PAGE_SIZE));
    const hasNext = page * LEDGER_PAGE_SIZE < totalCount;

    const amountClass = (amount) => {
        if (amount > 0) return styles.statusActive;
        if (amount < 0) return styles.statusBlocked;
        return styles.mutedText;
    };

    return (
        <div>
            <div className={shared.toolbar}>
                <div className={styles.ledgerField}>
                    <span>جهت</span>
                    <AdminSelect
                        value={direction}
                        onChange={changeDirection}
                        options={LEDGER_DIRECTIONS}
                        ariaLabel="فیلتر جهت تراکنش"
                        className={styles.ledgerSelect}
                    />
                </div>
                <div className={styles.ledgerField}>
                    <span>نوع</span>
                    <AdminSelect
                        value={type}
                        onChange={changeType}
                        options={LEDGER_TYPES}
                        ariaLabel="فیلتر نوع تراکنش"
                        className={styles.ledgerSelect}
                    />
                </div>
            </div>

            {loading && <div className={styles.loading}>در حال دریافت گردش نور...</div>}

            {!loading && error && (
                <div className={styles.drawerError} role="alert">{error}</div>
            )}

            {!loading && !error && items.length === 0 && (
                <div className={styles.purchaseSection}>
                    <div className={styles.empty}>تراکنشی با این فیلتر ثبت نشده است.</div>
                </div>
            )}

            {!loading && !error && items.length > 0 && (
                <div className={styles.purchaseSection}>
                    {items.map((item) => {
                        const amount = Number(item.amountNoor) || 0;
                        const gift = Number(item.giftAmountNoor) || 0;
                        const methodBadge = item.type === 'TopUp' ? PAYMENT_METHOD_BADGES[item.paymentMethod] : null;
                        const references = [
                            item.orderId ? { key: 'order', label: 'سفارش', value: item.orderId } : null,
                            item.topUpId ? { key: 'topup', label: 'شارژ', value: item.topUpId } : null,
                        ].filter(Boolean);

                        return (
                            <div key={item.transactionId} className={styles.card}>
                                <div className={styles.cardHeader}>
                                    <div className={styles.inlineGroup}>
                                        <h4 className={styles.cardTitleReset}>{ledgerTypeLabel(item.type)}</h4>
                                        {methodBadge && <AdminBadge text={methodBadge} variant="warning" />}
                                    </div>
                                    <span className={amountClass(amount)} dir="ltr">
                                        {`${amount > 0 ? '+' : amount < 0 ? '−' : ''}${formatLedgerNoor(amount)} نور`}
                                    </span>
                                </div>
                                {gift !== 0 && (
                                    <div className={styles.cardSubtext}>شامل {formatLedgerNoor(gift)} نور هدیه</div>
                                )}
                                <div className={styles.meta}>
                                    <span className={styles.cardDate}>{formatLedgerWhen(item.createdAtUtc)}</span>
                                    {references.length > 0 && (
                                        <div className={styles.inlineGroup}>
                                            {references.map((ref) => {
                                                const copyKey = `${item.transactionId}:${ref.key}`;
                                                return (
                                                    <AdminButton
                                                        key={ref.key}
                                                        variant="default"
                                                        onClick={() => copyText(copyKey, ref.value)}
                                                        title={String(ref.value)}
                                                        aria-label={`کپی شناسه ${ref.label}`}
                                                    >
                                                        <span>{ref.label}</span>
                                                        <span dir="ltr">{shortReference(ref.value)}</span>
                                                        {copiedKey === copyKey ? <Check size={14} /> : <Copy size={14} />}
                                                    </AdminButton>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {!loading && !error && totalCount > 0 && (
                <div className={shared.pagination}>
                    <button
                        type="button"
                        className={shared.pagination__btn}
                        onClick={() => setPage((current) => Math.max(1, current - 1))}
                        disabled={page <= 1}
                    >
                        قبلی
                    </button>
                    <span className={shared.pagination__info}>
                        صفحه {formatNumber(page)} از {formatNumber(totalPages)} ({formatNumber(totalCount)} تراکنش)
                    </span>
                    <button
                        type="button"
                        className={shared.pagination__btn}
                        onClick={() => setPage((current) => current + 1)}
                        disabled={!hasNext}
                    >
                        بعدی
                    </button>
                </div>
            )}
        </div>
    );
}

export default function UserDetailsDrawer({ userId, onClose }) {
    const [activeTab, setActiveTab] = useState('info'); // 'info' | 'purchases' | 'ledger' | 'comments'
    const [hasOpenedLedger, setHasOpenedLedger] = useState(false);
    const [showHiddenOrders, setShowHiddenOrders] = useState(false);
    const [byeMoneyOrdersOpen, setByeMoneyOrdersOpen] = useState(false);
    const [legacyOrdersOpen, setLegacyOrdersOpen] = useState(false);
    const [expandedOrders, setExpandedOrders] = useState({});
    const [trackedUserId, setTrackedUserId] = useState(userId);
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const { copiedKey, copyText } = useCopyFeedback();

    if (trackedUserId !== userId) {
        setTrackedUserId(userId);
        setActiveTab('info');
        setHasOpenedLedger(false);
        setShowHiddenOrders(false);
        setByeMoneyOrdersOpen(false);
        setLegacyOrdersOpen(false);
        setExpandedOrders({});
    }

    useEffect(() => {
        const handleKeyDown = (e) => {
            if (e.key === 'Escape') {
                onClose?.();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [onClose]);

    useEffect(() => {
        if (!userId) return undefined;
        let cancelled = false;

        const fetchDetails = async () => {
            setLoading(true);
            setError(null);
            try {
                const data = await fetchUserDetails(userId);
                if (!cancelled) setUser(data);
            } catch (err) {
                if (!cancelled) setError(err.message);
            } finally {
                if (!cancelled) setLoading(false);
            }
        };

        fetchDetails();
        return () => {
            cancelled = true;
        };
    }, [userId]);

    // Handle Comment Update Locally without fetching all details again
    const handleCommentUpdated = (commentId, changes) => {
        setUser(prev => ({
            ...prev,
            comments: prev.comments.map(c =>
                c.id === commentId ? { ...c, ...changes } : c
            )
        }));
    };

    const handleCommentDeleted = (commentId) => {
        setUser(prev => ({
            ...prev,
            comments: prev.comments.filter(c => c.id !== commentId),
            commentsTotal: Math.max((prev.commentsTotal ?? prev.comments.length) - 1, 0),
        }));
    };

    const fullName = user ? [user.firstName, user.lastName].filter(Boolean).join(' ').trim() : '';
    const headerTitle = !loading && user ? (fullName || user.username || 'پروفایل کاربر') : 'پروفایل کاربر';
    const commentsBadgeCount = user?.commentsTotal ?? user?.comments?.length ?? 0;

    const allByeMoneyOrders = user?.byeMoneyOrders || [];
    const visibleByeMoneyOrders = showHiddenOrders
        ? allByeMoneyOrders
        : allByeMoneyOrders.filter((o) => !HIDDEN_BYEMONEY_STATUSES.has(o.financialStatus));

    const allLegacyOrders = user?.orders || [];
    const visibleLegacyOrders = showHiddenOrders
        ? allLegacyOrders
        : allLegacyOrders.filter((o) => !isHiddenLegacyOrder(o));

    const hiddenOrdersCount =
        (allByeMoneyOrders.length - allByeMoneyOrders.filter((o) => !HIDDEN_BYEMONEY_STATUSES.has(o.financialStatus)).length) +
        (allLegacyOrders.length - allLegacyOrders.filter((o) => !isHiddenLegacyOrder(o)).length);

    const hasLegacySection = allLegacyOrders.length > 0 || Boolean(user?.legacyOrdersError);
    const groupedChapters = groupEnrolledChapters(user?.enrolledChapters);

    const toggleOrderItems = (orderId, defaultExpanded) => {
        setExpandedOrders((prev) => ({
            ...prev,
            [orderId]: !(prev[orderId] ?? defaultExpanded),
        }));
    };

    return (
        <div className={styles.drawerBackdrop} onClick={onClose} role="dialog" aria-modal="true">
            <div className={styles.drawer} onClick={e => e.stopPropagation()}>
                <div className={styles.drawerHeader}>
                    <div className={styles.drawerTitleGroup}>
                        <h2>{headerTitle}</h2>
                        {!loading && user && (
                            <AdminBadge
                                text={user.blocked ? 'مسدود' : 'فعال'}
                                variant={user.blocked ? 'error' : 'success'}
                            />
                        )}
                    </div>
                    <button
                        type="button"
                        className={styles.drawerCloseBtn}
                        onClick={onClose}
                        aria-label="بستن"
                    >
                        <X size={18} aria-hidden="true" />
                    </button>
                </div>

                <div className={styles.tabs}>
                    <button
                        className={`${styles.tabBtn} ${activeTab === 'info' ? styles['tabBtn--active'] : ''}`}
                        onClick={() => setActiveTab('info')}
                    >
                        اطلاعات
                    </button>
                    <button
                        className={`${styles.tabBtn} ${activeTab === 'purchases' ? styles['tabBtn--active'] : ''}`}
                        onClick={() => setActiveTab('purchases')}
                    >
                        خریدها
                    </button>
                    <button
                        className={`${styles.tabBtn} ${activeTab === 'ledger' ? styles['tabBtn--active'] : ''}`}
                        onClick={() => {
                            setActiveTab('ledger');
                            setHasOpenedLedger(true);
                        }}
                    >
                        گردش نور
                    </button>
                    <button
                        className={`${styles.tabBtn} ${activeTab === 'comments' ? styles['tabBtn--active'] : ''}`}
                        onClick={() => setActiveTab('comments')}
                    >
                        نظرات
                        {commentsBadgeCount > 0 && ` (${formatNumber(commentsBadgeCount)})`}
                    </button>
                </div>

                <div className={styles.drawerContent}>
                    {loading && <div className={styles.loading}>در حال بارگذاری اطلاعات...</div>}

                    {error && (
                        <div className={styles.drawerError} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <AlertTriangle size={16} aria-hidden="true" />
                            <span>{error}</span>
                        </div>
                    )}

                    {!loading && !error && user && (
                        <>
                            {/* TAB: INFO */}
                            {activeTab === 'info' && (
                                <div className={styles.infoGrid}>
                                    <div className={styles.infoRow}>
                                        <span>نام و نام خانوادگی:</span>
                                        <span>{fullName || '—'}</span>
                                    </div>
                                    <div className={styles.infoRow}>
                                        <span>نام کاربری:</span>
                                        <span>{user.username}</span>
                                    </div>
                                    <div className={styles.infoRow}>
                                        <span>ایمیل:</span>
                                        <span className={styles.inlineGroup}>
                                            <span dir="ltr">{user.email}</span>
                                            {user.email && user.email !== '—' && (
                                                <button
                                                    type="button"
                                                    className={styles.compactCopyBtn}
                                                    onClick={() => copyText('info-email', user.email)}
                                                    aria-label="کپی ایمیل"
                                                    title="کپی ایمیل"
                                                >
                                                    {copiedKey === 'info-email' ? <Check size={14} /> : <Copy size={14} />}
                                                </button>
                                            )}
                                        </span>
                                    </div>
                                    <div className={styles.infoRow}>
                                        <span>شماره موبایل:</span>
                                        <span className={styles.inlineGroup}>
                                            <span dir="ltr">{user.phoneNumber}</span>
                                            {user.phoneNumber && user.phoneNumber !== '—' && (
                                                <>
                                                    <button
                                                        type="button"
                                                        className={styles.compactCopyBtn}
                                                        onClick={() => copyText('info-phone', user.phoneNumber)}
                                                        aria-label="کپی شماره موبایل"
                                                        title="کپی شماره موبایل"
                                                    >
                                                        {copiedKey === 'info-phone' ? <Check size={14} /> : <Copy size={14} />}
                                                    </button>
                                                    {user.isMobileVerified ? (
                                                        <span className={styles.verifiedIconWrap} title="موبایل تأیید شده">
                                                            <CheckCircle2
                                                                size={16}
                                                                className={styles.verifiedIcon}
                                                                aria-label="موبایل تأیید شده"
                                                            />
                                                        </span>
                                                    ) : (
                                                        <span className={styles.verifiedIconWrap} title="موبایل تأیید نشده">
                                                            <XCircle
                                                                size={16}
                                                                className={styles.unverifiedIcon}
                                                                aria-label="موبایل تأیید نشده"
                                                            />
                                                        </span>
                                                    )}
                                                </>
                                            )}
                                        </span>
                                    </div>
                                    <div className={styles.infoRow}>
                                        <span>نقش:</span>
                                        <span><AdminBadge text={user.role || 'نامشخص'} /></span>
                                    </div>
                                    <div className={styles.infoRow}>
                                        <span>وضعیت حساب:</span>
                                        <span className={user.blocked ? styles.statusBlocked : styles.statusActive}>
                                            {user.blocked ? 'مسدود' : 'فعال'}
                                        </span>
                                    </div>
                                    <div className={styles.infoRow}>
                                        <span>تاریخ عضویت:</span>
                                        <span>{formatPersianDateSafe(user.createdAt, { dateStyle: 'long', timeStyle: 'short' })}</span>
                                    </div>
                                </div>
                            )}

                            {/* TAB: PURCHASES */}
                            {activeTab === 'purchases' && (
                                <div>
                                    {/* دسترسی‌های فعال دوره‌ها و فصل‌ها */}
                                    <div className={styles.purchaseSection}>
                                        <h3>
                                            دسترسی‌های فعال دوره‌ها و فصل‌ها (
                                            {formatNumber((user.courses?.length || 0) + (user.enrolledChapters?.length || 0))}
                                            )
                                        </h3>
                                        {user.courses?.length > 0 || user.enrolledChapters?.length > 0 ? (
                                            <>
                                                {user.courses?.map(c => (
                                                    <div key={`course-${c.id}`} className={styles.card}>
                                                        <div className={styles.meta}>
                                                            <h4 className={styles.cardTitleReset}>{c.title}</h4>
                                                            <AdminBadge text="دوره کامل" variant="success" />
                                                        </div>
                                                    </div>
                                                ))}
                                                {groupedChapters.map((group) => (
                                                    <div key={`course-chapters-${group.courseTitle}`} className={styles.card}>
                                                        <div className={styles.meta}>
                                                            <h4 className={styles.cardTitleReset}>{group.courseTitle}</h4>
                                                            <AdminBadge
                                                                text={`${formatNumber(group.chapters.length)} فصل`}
                                                                variant="warning"
                                                            />
                                                        </div>
                                                        <ul className={styles.cardItemsList}>
                                                            {group.chapters.map((ch) => (
                                                                <li key={`chapter-${ch.id}-${ch.integrationId || ''}`}>
                                                                    {ch.title}
                                                                </li>
                                                            ))}
                                                        </ul>
                                                    </div>
                                                ))}
                                            </>
                                        ) : (
                                            <div className={styles.empty}>هیچ دوره یا فصلی فعال نشده است.</div>
                                        )}
                                    </div>

                                    {(allByeMoneyOrders.length > 0 || allLegacyOrders.length > 0) && (
                                        <div className={styles.ordersFilterBar}>
                                            <label className={styles.ordersFilterToggle}>
                                                <input
                                                    type="checkbox"
                                                    checked={showHiddenOrders}
                                                    onChange={(e) => setShowHiddenOrders(e.target.checked)}
                                                />
                                                <span>
                                                    نمایش سفارش‌های ناموفق و لغوشده
                                                    {hiddenOrdersCount > 0 && ` (${formatNumber(hiddenOrdersCount)})`}
                                                </span>
                                            </label>
                                        </div>
                                    )}

                                    {/* سفارش‌های سامانه مالی (ByeMoney) */}
                                    <div className={styles.purchaseSection}>
                                        <button
                                            type="button"
                                            className={styles.accordionToggle}
                                            onClick={() => setByeMoneyOrdersOpen((prev) => !prev)}
                                            aria-expanded={byeMoneyOrdersOpen}
                                        >
                                            <span>
                                                سفارش‌های سامانه مالی ({formatNumber(visibleByeMoneyOrders.length)})
                                            </span>
                                            {byeMoneyOrdersOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                                        </button>

                                        {byeMoneyOrdersOpen && (
                                            <>
                                                {user.byeMoneyOrdersError && (
                                                    <div className={styles.refreshNotice} role="alert" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                                        <AlertTriangle size={14} aria-hidden="true" />
                                                        <span>{user.byeMoneyOrdersError}</span>
                                                    </div>
                                                )}
                                                {user.byeMoneyOrdersTotalCount > allByeMoneyOrders.length && (
                                                    <div className={styles.refreshNotice}>
                                                        <span>
                                                            نمایش {formatNumber(allByeMoneyOrders.length)} سفارش اخیر از {formatNumber(user.byeMoneyOrdersTotalCount)} سفارش
                                                        </span>
                                                    </div>
                                                )}
                                                {visibleByeMoneyOrders.length > 0 ? (
                                                    visibleByeMoneyOrders.map((o, idx) => {
                                                        const finCfg = getFinancialStatusConfig(o.financialStatus);
                                                        const defaultExpanded = idx === 0;
                                                        const isItemsExpanded = expandedOrders[o.orderId] ?? defaultExpanded;
                                                        const orderQuery = encodeURIComponent(o.shortOrderNumber || o.orderId);
                                                        return (
                                                            <div key={o.orderId} className={styles.card}>
                                                                <div className={styles.cardHeader}>
                                                                    <h4>
                                                                        <Link
                                                                            href={`/admin/orders?tab=all&q=${orderQuery}`}
                                                                            className={styles.orderLink}
                                                                            onClick={onClose}
                                                                        >
                                                                            سفارش #{o.shortOrderNumber || o.orderId}
                                                                        </Link>
                                                                    </h4>
                                                                    <span className={styles.cardDate}>
                                                                        {formatPersianDateSafe(o.createdAt, { dateStyle: 'medium', timeStyle: 'short' })}
                                                                    </span>
                                                                </div>
                                                                <div className={styles.meta}>
                                                                    <AdminBadge text={finCfg.label} variant={finCfg.variant} />
                                                                    <span>{formatNumber(o.totalPrice)} {o.currency || 'نور'}</span>
                                                                </div>
                                                                {Number(o.refundedAmountInNoor) > 0 && (
                                                                    <div className={styles.cardSubtext}>
                                                                        مبلغ برگشت‌خورده: {formatNumber(o.refundedAmountInNoor)} {o.currency || 'نور'}
                                                                    </div>
                                                                )}
                                                                {o.items?.length > 0 ? (
                                                                    <>
                                                                        <button
                                                                            type="button"
                                                                            className={styles.itemsToggleBtn}
                                                                            onClick={() => toggleOrderItems(o.orderId, defaultExpanded)}
                                                                            aria-expanded={isItemsExpanded}
                                                                        >
                                                                            {isItemsExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                                                                            <span>
                                                                                {isItemsExpanded
                                                                                    ? 'بستن اقلام'
                                                                                    : `مشاهده اقلام (${formatNumber(o.items.length)})`}
                                                                            </span>
                                                                        </button>
                                                                        {isItemsExpanded && (
                                                                            <ul className={styles.cardItemsList}>
                                                                                {o.items.map((it) => (
                                                                                    <li key={it.id}>
                                                                                        {it.title}
                                                                                        {it.quantity > 1 && ` (×${formatNumber(it.quantity)})`}
                                                                                        {it.amountInNoor !== null && it.amountInNoor !== undefined && (
                                                                                            <span className={styles.mutedText}> — {formatNumber(it.amountInNoor)} نور</span>
                                                                                        )}
                                                                                    </li>
                                                                                ))}
                                                                            </ul>
                                                                        )}
                                                                    </>
                                                                ) : o.itemCount > 0 ? (
                                                                    <div className={styles.cardSubtext}>
                                                                        {formatNumber(o.itemCount)} آیتم
                                                                    </div>
                                                                ) : null}
                                                            </div>
                                                        );
                                                    })
                                                ) : !user.byeMoneyOrdersError ? (
                                                    <div className={styles.empty}>
                                                        {allByeMoneyOrders.length > 0 && !showHiddenOrders
                                                            ? 'سفارش موفقی در سامانه مالی ثبت نشده است.'
                                                            : 'هیچ سفارشی در سامانه مالی ثبت نشده است.'}
                                                    </div>
                                                ) : null}
                                            </>
                                        )}
                                    </div>

                                    {/* سفارش‌های قدیمی فروشگاه (Strapi) */}
                                    {hasLegacySection && (
                                        <div className={styles.purchaseSection}>
                                            <button
                                                type="button"
                                                className={styles.accordionToggle}
                                                onClick={() => setLegacyOrdersOpen((prev) => !prev)}
                                                aria-expanded={legacyOrdersOpen}
                                            >
                                                <span>
                                                    سفارشات قدیمی فروشگاه ({formatNumber(visibleLegacyOrders.length)})
                                                </span>
                                                {legacyOrdersOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                                            </button>

                                            {legacyOrdersOpen && (
                                                <>
                                                    {user.legacyOrdersError && (
                                                        <div className={styles.refreshNotice} role="alert" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                                            <AlertTriangle size={14} aria-hidden="true" />
                                                            <span>{user.legacyOrdersError}</span>
                                                        </div>
                                                    )}
                                                    {visibleLegacyOrders.length > 0 ? (
                                                        visibleLegacyOrders.map(o => (
                                                            <div key={o.id} className={styles.card}>
                                                                <div className={styles.cardHeader}>
                                                                    <h4>سفارش #{o.id}</h4>
                                                                    <span className={styles.cardDate}>
                                                                        {formatPersianDateSafe(o.createdAt, { dateStyle: 'medium' })}
                                                                    </span>
                                                                </div>
                                                                <div className={styles.meta}>
                                                                    <div className={styles.inlineGroup}>
                                                                        <AdminBadge status={o.paymentStatus} />
                                                                        {o.orderStatus && (
                                                                            <AdminBadge text={o.orderStatus} variant="default" />
                                                                        )}
                                                                    </div>
                                                                    <span>{formatNumber(o.totalPrice)} {o.currency || 'تومان'}</span>
                                                                </div>
                                                                {o.items?.length > 0 && (
                                                                    <ul className={styles.cardItemsList}>
                                                                        {o.items.map((it) => (
                                                                            <li key={it.id}>
                                                                                {it.title}
                                                                                {it.quantity > 1 && ` (×${formatNumber(it.quantity)})`}
                                                                            </li>
                                                                        ))}
                                                                    </ul>
                                                                )}
                                                            </div>
                                                        ))
                                                    ) : !user.legacyOrdersError ? (
                                                        <div className={styles.empty}>
                                                            سفارش فعالی در سفارشات قدیمی وجود ندارد.
                                                        </div>
                                                    ) : null}
                                                </>
                                            )}
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* TAB: COMMENTS */}
                            {activeTab === 'comments' && (
                                <div>
                                    {user.commentsError && (
                                        <div className={styles.refreshNotice} role="alert" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                            <AlertTriangle size={14} aria-hidden="true" />
                                            <span>{user.commentsError}</span>
                                        </div>
                                    )}
                                    {user.commentsTotal > (user.comments?.length || 0) && (
                                        <div className={styles.refreshNotice}>
                                            <span>
                                                نمایش {formatNumber(user.comments.length)} نظر آخر از {formatNumber(user.commentsTotal)} نظر
                                            </span>
                                        </div>
                                    )}
                                    {user.comments?.length > 0 ? (
                                        user.comments.map(comment => (
                                            <UserCommentItem
                                                key={comment.id}
                                                comment={comment}
                                                onUpdate={(changes) => handleCommentUpdated(comment.id, changes)}
                                                onDelete={() => handleCommentDeleted(comment.id)}
                                            />
                                        ))
                                    ) : !user.commentsError ? (
                                        <div className={styles.purchaseSection}>
                                            <div className={styles.empty}>این کاربر هیچ نظری ثبت نکرده است.</div>
                                        </div>
                                    ) : null}
                                </div>
                            )}

                            {hasOpenedLedger && (
                                <div className={activeTab === 'ledger' ? undefined : styles.hiddenTab}>
                                    <UserLedgerTab
                                        key={user.documentId || userId}
                                        userExternalId={user.documentId}
                                    />
                                </div>
                            )}
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}
