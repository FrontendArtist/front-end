'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
    BookOpen,
    Check,
    CheckCircle2,
    ChevronDown,
    ChevronUp,
    Coins,
    Copy,
    MessageSquare,
    Phone,
    ShoppingBag,
    User,
    XCircle,
} from 'lucide-react';
import styles from './Users.module.scss';
import shared from '../Shared/AdminShared.module.scss';
import drawerStyles from '../Shared/AdminDrawer.module.scss';
import UserCommentItem from './UserCommentItem';
import AdminBadge from '../Shared/AdminBadge';
import AdminButton from '../Shared/AdminButton';
import AdminSelect from '../Shared/AdminSelect';
import { AdminErrorState, AdminSkeleton } from '../Shared/AdminStates';
import AdminDrawer, {
    AdminDrawerActionButton,
    AdminDrawerAlert,
    AdminDrawerCard,
    AdminDrawerEmpty,
    AdminDrawerField,
    AdminDrawerFields,
    AdminDrawerProfile,
} from '../Shared/AdminDrawer';

import { fetchUserDetails } from '@/lib/client/admin/usersClient';
import { getAdminUserLedgerTransactions } from '@/lib/admin/adminUsersApi';
import { formatPersianDateSafe } from '@/lib/admin/formatPersianDate';
import { getFinancialStatusConfig } from '@/lib/admin/orderTracking';
import { dedupeCourses, isCourseDraft } from '@/lib/courseDeduplication';
import { ROLE_MAP } from '@/utils/enumMappers';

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

function getRoleBadgeVariant(role) {
    const normalized = String(role || '').trim().toLowerCase();
    if (normalized === 'admin' || normalized === 'administrator') return 'error';
    if (normalized === 'financial_manager' || normalized === 'financial manager') return 'info';
    return 'default';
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
        <div className={drawerStyles.stack}>
            <div className={styles.ledgerToolbar}>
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

            {loading && <AdminSkeleton variant="cards" count={3} />}

            {!loading && error && <AdminErrorState message={error} />}

            {!loading && !error && items.length === 0 && (
                <AdminDrawerEmpty icon={Coins} message="تراکنشی با این فیلتر ثبت نشده است." />
            )}

            {!loading && !error && items.length > 0 && (
                <div className={drawerStyles.stack}>
                    {items.map((item) => {
                        const amount = Number(item.amountNoor) || 0;
                        const gift = Number(item.giftAmountNoor) || 0;
                        const methodBadge = item.type === 'TopUp' ? PAYMENT_METHOD_BADGES[item.paymentMethod] : null;
                        const references = [
                            item.orderId ? { key: 'order', label: 'سفارش', value: item.orderId } : null,
                            item.topUpId ? { key: 'topup', label: 'شارژ', value: item.topUpId } : null,
                        ].filter(Boolean);

                        return (
                            <div key={item.transactionId} className={styles.subCard}>
                                <div className={styles.cardHeader}>
                                    <div className={styles.inlineGroup}>
                                        <h4 className={styles.cardTitleReset}>{ledgerTypeLabel(item.type)}</h4>
                                        {methodBadge && <AdminBadge text={methodBadge} variant="warning" />}
                                    </div>
                                    <span className={`${styles.tabularValue} ${amountClass(amount)}`} dir="ltr">
                                        {`${amount > 0 ? '+' : amount < 0 ? '−' : ''}${formatLedgerNoor(amount)} نور`}
                                    </span>
                                </div>
                                {gift !== 0 && (
                                    <div className={styles.cardSubtext}>شامل {formatLedgerNoor(gift)} نور هدیه</div>
                                )}
                                <div className={styles.cardMeta}>
                                    <span className={styles.cardDate}>{formatLedgerWhen(item.createdAtUtc)}</span>
                                    {references.length > 0 && (
                                        <div className={styles.inlineGroup}>
                                            {references.map((ref) => {
                                                const copyKey = `${item.transactionId}:${ref.key}`;
                                                return (
                                                    <AdminButton
                                                        key={ref.key}
                                                        variant="secondary"
                                                        size="sm"
                                                        icon={copiedKey === copyKey ? Check : Copy}
                                                        onClick={() => copyText(copyKey, ref.value)}
                                                        title={String(ref.value)}
                                                        aria-label={`کپی شناسه ${ref.label}`}
                                                    >
                                                        <span>{ref.label}</span>
                                                        <span dir="ltr" className={styles.tabularValue}>
                                                            {shortReference(ref.value)}
                                                        </span>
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
                    <span className={`${shared.pagination__info} ${styles.tabularValue}`}>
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
    const [reloadTick, setReloadTick] = useState(0);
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

    const reloadDetails = useCallback(() => {
        setReloadTick((prev) => prev + 1);
    }, []);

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
                if (!cancelled) setError(err.message || 'خطا در دریافت اطلاعات کاربر');
            } finally {
                if (!cancelled) setLoading(false);
            }
        };

        fetchDetails();
        return () => {
            cancelled = true;
        };
    }, [userId, reloadTick]);

    const handleCommentUpdated = (commentId, changes) => {
        setUser((prev) => ({
            ...prev,
            comments: prev.comments.map((c) => (c.id === commentId ? { ...c, ...changes } : c)),
        }));
    };

    const handleCommentDeleted = (commentId) => {
        setUser((prev) => ({
            ...prev,
            comments: prev.comments.filter((c) => c.id !== commentId),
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
    const uniqueCourses = dedupeCourses(user?.courses || [], { excludeDrafts: false });
    const activeEnrollmentsCount = uniqueCourses.length + (user?.enrolledChapters?.length || 0);
    const purchasesBadgeCount = user
        ? activeEnrollmentsCount + visibleByeMoneyOrders.length + visibleLegacyOrders.length
        : 0;

    const toggleOrderItems = (orderId, defaultExpanded) => {
        setExpandedOrders((prev) => ({
            ...prev,
            [orderId]: !(prev[orderId] ?? defaultExpanded),
        }));
    };

    const badges = !loading && user
        ? [
            {
                key: 'status',
                label: user.blocked ? 'مسدود' : 'فعال',
                variant: user.blocked ? 'error' : 'success',
            },
            {
                key: 'role',
                label: ROLE_MAP[user.role] || user.role || 'نامشخص',
                variant: getRoleBadgeVariant(user.role),
            },
            {
                key: 'mobile',
                label: user.isMobileVerified ? 'موبایل تأیید شده' : 'موبایل تأیید نشده',
                variant: user.isMobileVerified ? 'success' : 'warning',
            },
        ]
        : [];

    const tabs = [
        { key: 'info', label: 'اطلاعات', icon: User },
        { key: 'purchases', label: 'خریدها', icon: ShoppingBag, count: purchasesBadgeCount },
        { key: 'ledger', label: 'گردش نور', icon: Coins },
        { key: 'comments', label: 'نظرات', icon: MessageSquare, count: commentsBadgeCount },
    ];

    const handleTabChange = (nextTab) => {
        setActiveTab(nextTab);
        if (nextTab === 'ledger') {
            setHasOpenedLedger(true);
        }
    };

    const hasValidPhone = Boolean(user?.phoneNumber && user.phoneNumber !== '—');
    const hasValidEmail = Boolean(user?.email && user.email !== '—');
    const hasValidUsername = Boolean(user?.username && user.username !== '—');

    return (
        <AdminDrawer
            isOpen
            onClose={onClose}
            eyebrow="پروفایل کاربر"
            title={headerTitle}
            actions={
                user?.documentId ? (
                    <AdminDrawerActionButton
                        icon={copiedKey === 'doc-id' ? Check : Copy}
                        label={copiedKey === 'doc-id' ? 'کپی شد' : 'کپی شناسه'}
                        title="کپی شناسهٔ یکتای کاربر"
                        onClick={() => copyText('doc-id', user.documentId)}
                    />
                ) : null
            }
            onRefresh={reloadDetails}
            refreshing={loading}
            badges={badges}
            tabs={tabs}
            activeTab={activeTab}
            onTabChange={handleTabChange}
            tabsAriaLabel="بخش‌های پروفایل کاربر"
            loading={loading}
            loadingLabel="در حال دریافت اطلاعات کاربر"
            error={!loading && (error || !user) ? (error || 'اطلاعات کاربر در دسترس نیست.') : null}
            onRetry={reloadDetails}
        >
            {user && (
                <>
                    {/* TAB: INFO */}
                    {activeTab === 'info' && (
                        <div className={drawerStyles.stack}>
                            <AdminDrawerProfile
                                icon={User}
                                name={fullName || user.username || 'کاربر'}
                                ariaLabel="خلاصه کاربر"
                                subtitle={
                                    hasValidPhone ? (
                                        <>
                                            <Phone size={12} aria-hidden="true" />
                                            <span>{user.phoneNumber}</span>
                                        </>
                                    ) : hasValidUsername ? (
                                        `@${user.username}`
                                    ) : null
                                }
                                trailing={
                                    <AdminBadge
                                        text={user.blocked ? 'مسدود' : 'فعال'}
                                        variant={user.blocked ? 'error' : 'success'}
                                    />
                                }
                            />

                            <AdminDrawerCard title="مشخصات حساب" ariaLabel="مشخصات حساب">
                                <AdminDrawerFields>
                                    <AdminDrawerField label="نام و نام خانوادگی">
                                        {fullName || '—'}
                                    </AdminDrawerField>

                                    <AdminDrawerField label="نام کاربری" ltr={hasValidUsername}>
                                        <span className={styles.inlineGroup}>
                                            <span>{user.username || '—'}</span>
                                            {hasValidUsername && (
                                                <button
                                                    type="button"
                                                    className={styles.compactCopyBtn}
                                                    onClick={() => copyText('info-username', user.username)}
                                                    aria-label="کپی نام کاربری"
                                                    title="کپی نام کاربری"
                                                >
                                                    {copiedKey === 'info-username' ? <Check size={13} /> : <Copy size={13} />}
                                                </button>
                                            )}
                                        </span>
                                    </AdminDrawerField>

                                    <AdminDrawerField label="ایمیل" ltr={hasValidEmail}>
                                        <span className={styles.inlineGroup}>
                                            <span>{user.email || '—'}</span>
                                            {hasValidEmail && (
                                                <button
                                                    type="button"
                                                    className={styles.compactCopyBtn}
                                                    onClick={() => copyText('info-email', user.email)}
                                                    aria-label="کپی ایمیل"
                                                    title="کپی ایمیل"
                                                >
                                                    {copiedKey === 'info-email' ? <Check size={13} /> : <Copy size={13} />}
                                                </button>
                                            )}
                                        </span>
                                    </AdminDrawerField>

                                    <AdminDrawerField label="شماره موبایل" ltr={hasValidPhone}>
                                        <span className={styles.inlineGroup}>
                                            <span>{user.phoneNumber || '—'}</span>
                                            {hasValidPhone && (
                                                <>
                                                    <button
                                                        type="button"
                                                        className={styles.compactCopyBtn}
                                                        onClick={() => copyText('info-phone', user.phoneNumber)}
                                                        aria-label="کپی شماره موبایل"
                                                        title="کپی شماره موبایل"
                                                    >
                                                        {copiedKey === 'info-phone' ? <Check size={13} /> : <Copy size={13} />}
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
                                    </AdminDrawerField>

                                    <AdminDrawerField label="نقش">
                                        <AdminBadge status={user.role || 'نامشخص'} />
                                    </AdminDrawerField>

                                    <AdminDrawerField label="وضعیت حساب">
                                        <span className={user.blocked ? styles.statusBlocked : styles.statusActive}>
                                            {user.blocked ? 'مسدود' : 'فعال'}
                                        </span>
                                    </AdminDrawerField>

                                    <AdminDrawerField label="تاریخ عضویت" fullWidth>
                                        {formatPersianDateSafe(user.createdAt, { dateStyle: 'long', timeStyle: 'short' })}
                                    </AdminDrawerField>
                                </AdminDrawerFields>
                            </AdminDrawerCard>
                        </div>
                    )}

                    {/* TAB: PURCHASES */}
                    {activeTab === 'purchases' && (
                        <div className={drawerStyles.stack}>
                            {/* دسترسی‌های فعال دوره‌ها و فصل‌ها */}
                            <AdminDrawerCard
                                title="دسترسی‌های فعال دوره‌ها و فصل‌ها"
                                icon={BookOpen}
                                actions={
                                    <AdminBadge
                                        text={`${formatNumber(activeEnrollmentsCount)} مورد`}
                                        variant="default"
                                    />
                                }
                            >
                                {activeEnrollmentsCount > 0 ? (
                                    <div className={styles.cardList}>
                                        {uniqueCourses.map((c) => {
                                            const unpublished = c.isPublished === false || isCourseDraft(c);
                                            return (
                                                <div key={`course-${c.documentId || c.id}`} className={styles.subCard}>
                                                    <div className={styles.cardMeta}>
                                                        <h4 className={styles.cardTitleReset}>{c.title}</h4>
                                                        <div className={styles.inlineGroup}>
                                                            {unpublished && <AdminBadge text="منتشرنشده" variant="warning" />}
                                                            <AdminBadge text="دوره کامل" variant={unpublished ? 'default' : 'success'} />
                                                        </div>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                        {groupedChapters.map((group) => (
                                            <div key={`course-chapters-${group.courseTitle}`} className={styles.subCard}>
                                                <div className={styles.cardMeta}>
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
                                    </div>
                                ) : (
                                    <AdminDrawerEmpty
                                        icon={BookOpen}
                                        message="هیچ دوره یا فصلی فعال نشده است."
                                    />
                                )}
                            </AdminDrawerCard>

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
                            <div className={styles.accordionSection}>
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
                                    <div className={styles.accordionContent}>
                                        {user.byeMoneyOrdersError && (
                                            <AdminDrawerAlert variant="error">
                                                {user.byeMoneyOrdersError}
                                            </AdminDrawerAlert>
                                        )}
                                        {user.byeMoneyOrdersTotalCount > allByeMoneyOrders.length && (
                                            <AdminDrawerAlert variant="info">
                                                نمایش {formatNumber(allByeMoneyOrders.length)} سفارش اخیر از{' '}
                                                {formatNumber(user.byeMoneyOrdersTotalCount)} سفارش
                                            </AdminDrawerAlert>
                                        )}
                                        {visibleByeMoneyOrders.length > 0 ? (
                                            visibleByeMoneyOrders.map((o, idx) => {
                                                const finCfg = getFinancialStatusConfig(o.financialStatus);
                                                const defaultExpanded = idx === 0;
                                                const isItemsExpanded = expandedOrders[o.orderId] ?? defaultExpanded;
                                                const orderQuery = encodeURIComponent(o.shortOrderNumber || o.orderId);
                                                return (
                                                    <div key={o.orderId} className={styles.subCard}>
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
                                                                {formatPersianDateSafe(o.createdAt, {
                                                                    dateStyle: 'medium',
                                                                    timeStyle: 'short',
                                                                })}
                                                            </span>
                                                        </div>
                                                        <div className={styles.cardMeta}>
                                                            <AdminBadge text={finCfg.label} variant={finCfg.variant} />
                                                            <span className={styles.tabularValue}>
                                                                {formatNumber(o.totalPrice)} {o.currency || 'نور'}
                                                            </span>
                                                        </div>
                                                        {Number(o.refundedAmountInNoor) > 0 && (
                                                            <div className={styles.cardSubtext}>
                                                                مبلغ برگشت‌خورده: {formatNumber(o.refundedAmountInNoor)}{' '}
                                                                {o.currency || 'نور'}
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
                                                                                    <span className={styles.mutedText}>
                                                                                        {' '}
                                                                                        — {formatNumber(it.amountInNoor)} نور
                                                                                    </span>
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
                                            <AdminDrawerEmpty
                                                icon={ShoppingBag}
                                                message={
                                                    allByeMoneyOrders.length > 0 && !showHiddenOrders
                                                        ? 'سفارش موفقی در سامانه مالی ثبت نشده است.'
                                                        : 'هیچ سفارشی در سامانه مالی ثبت نشده است.'
                                                }
                                            />
                                        ) : null}
                                    </div>
                                )}
                            </div>

                            {/* سفارش‌های قدیمی فروشگاه (Strapi) */}
                            {hasLegacySection && (
                                <div className={styles.accordionSection}>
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
                                        <div className={styles.accordionContent}>
                                            {user.legacyOrdersError && (
                                                <AdminDrawerAlert variant="error">
                                                    {user.legacyOrdersError}
                                                </AdminDrawerAlert>
                                            )}
                                            {visibleLegacyOrders.length > 0 ? (
                                                visibleLegacyOrders.map((o) => (
                                                    <div key={o.id} className={styles.subCard}>
                                                        <div className={styles.cardHeader}>
                                                            <h4>سفارش #{o.id}</h4>
                                                            <span className={styles.cardDate}>
                                                                {formatPersianDateSafe(o.createdAt, { dateStyle: 'medium' })}
                                                            </span>
                                                        </div>
                                                        <div className={styles.cardMeta}>
                                                            <div className={styles.inlineGroup}>
                                                                <AdminBadge status={o.paymentStatus} />
                                                                {o.orderStatus && (
                                                                    <AdminBadge text={o.orderStatus} variant="default" />
                                                                )}
                                                            </div>
                                                            <span className={styles.tabularValue}>
                                                                {formatNumber(o.totalPrice)} {o.currency || 'تومان'}
                                                            </span>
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
                                                <AdminDrawerEmpty
                                                    icon={ShoppingBag}
                                                    message="سفارش فعالی در سفارشات قدیمی وجود ندارد."
                                                />
                                            ) : null}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    )}

                    {/* TAB: COMMENTS */}
                    {activeTab === 'comments' && (
                        <div className={drawerStyles.stack}>
                            {user.commentsError && (
                                <AdminDrawerAlert variant="error">
                                    {user.commentsError}
                                </AdminDrawerAlert>
                            )}
                            {user.commentsTotal > (user.comments?.length || 0) && (
                                <AdminDrawerAlert variant="info">
                                    نمایش {formatNumber(user.comments.length)} نظر آخر از{' '}
                                    {formatNumber(user.commentsTotal)} نظر
                                </AdminDrawerAlert>
                            )}
                            {user.comments?.length > 0 ? (
                                user.comments.map((comment) => (
                                    <UserCommentItem
                                        key={comment.id}
                                        comment={comment}
                                        onUpdate={(changes) => handleCommentUpdated(comment.id, changes)}
                                        onDelete={() => handleCommentDeleted(comment.id)}
                                    />
                                ))
                            ) : !user.commentsError ? (
                                <AdminDrawerEmpty
                                    icon={MessageSquare}
                                    message="این کاربر هیچ نظری ثبت نکرده است."
                                />
                            ) : null}
                        </div>
                    )}

                    {/* TAB: LEDGER */}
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
        </AdminDrawer>
    );
}
