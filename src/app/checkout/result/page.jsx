'use client';

import { useEffect, useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import useCompletedOrderCart from '@/hooks/useCompletedOrderCart';
import useCourseCheckoutResult from '@/hooks/useCourseCheckoutResult';
import useBatchCheckoutResult from '@/hooks/useBatchCheckoutResult';
import useReviewNoticeText from '@/hooks/useReviewNoticeText';
import { formatPrice } from '@/lib/formatters';
import { formatChapterDisplayTitle, getRememberedChapterCourse } from '@/lib/courseTitleUtils';

import { 
    CheckCircle2, 
    XCircle, 
    AlertTriangle, 
    Receipt, 
    GraduationCap, 
    ArrowRight, 
    RotateCcw, 
    Home, 
    Copy, 
    Check, 
    Wallet, 
    Loader2,
    ChevronDown,
    CreditCard
} from 'lucide-react';
import styles from './page.module.scss';

function CheckoutResultContent() {
    const searchParams = useSearchParams();
    useCompletedOrderCart(searchParams.get('status'), searchParams.get('orderType') === 'light_topup' ? null : searchParams.get('orderId'));
    const [mounted, setMounted] = useState(false);
    const [copiedKey, setCopiedKey] = useState(null);
    const [remoteCourseTitles, setRemoteCourseTitles] = useState({});

    const status = searchParams.get('status') || 'unknown';
    const orderId = searchParams.get('orderId') || '';
    const traceNo = searchParams.get('traceNo') || '';
    const message = searchParams.get('message') || '';
    const isTopUp = searchParams.get('orderType') === 'light_topup';
    const topUpId = searchParams.get('topUpId') || '';
    const isWalletPurchase = searchParams.get('source') === 'noor';
    const courseId = isWalletPurchase ? searchParams.get('courseId') || '' : '';
    const cartId = searchParams.get('cartId') || '';
    const batchId = searchParams.get('batchId') || '';
    const batchCheckout = useBatchCheckoutResult({
        batchId,
        topUpId: isTopUp || batchId ? topUpId : '',
    });
    const disableSingleResult = Boolean(batchId) || batchCheckout.isProbing || batchCheckout.isBatchMode;
    const checkout = useCourseCheckoutResult(
        disableSingleResult ? '' : courseId,
        disableSingleResult ? '' : (isTopUp ? topUpId : ''),
        disableSingleResult ? '' : cartId,
        status,
    );
    const isCoursePurchase = Boolean(cartId) || isWalletPurchase || checkout.courses.length > 0;
    const isTrackedCheckout = Boolean(topUpId || cartId || courseId);
    const isAwaitingCheckoutResult = isTrackedCheckout && ['idle', 'checking', 'unknown', 'paymentPending', 'activating', 'pendingSync', 'financialReview'].includes(checkout.phase);
    const isOrderVerificationPending = status === 'order_verification_pending';
    const orderVerificationMessage = 'پرداخت شما تأیید شده است، اما تکمیل سفارش نیازمند بررسی است. لطفاً مجدداً پرداخت نکنید.';
    const hasKnownResult = ['completed', 'standalone', 'paymentFailed', 'accessMissing', 'activating', 'incomplete'].includes(checkout.phase);
    const isSinglePollingTimedOut = !isOrderVerificationPending && !hasKnownResult && Boolean(checkout.pollingTimedOut);
    const isFinancialReview = !isOrderVerificationPending && !hasKnownResult && !checkout.paid && (status === 'financial_review' || checkout.phase === 'financialReview' || Boolean(checkout.isUnderReview));
    const isPendingSync = !isOrderVerificationPending && !hasKnownResult && !checkout.paid && (status === 'pending_sync' || (status === 'unknown' && !isTrackedCheckout && !batchId) || checkout.phase === 'pendingSync' || isSinglePollingTimedOut);
    const isReviewOrPending = !isOrderVerificationPending && !hasKnownResult && !checkout.paid && Boolean(
        isFinancialReview ||
        isPendingSync ||
        checkout.phase === 'financialReview' ||
        checkout.phase === 'pendingSync' ||
        checkout.isUnderReview ||
        (Boolean(message) && (
            message.includes('در حال بررسی') ||
            message.includes('بررسی مالی') ||
            message.includes('همگام‌سازی') ||
            message.includes('رسیدگی مالی') ||
            message.includes('صف بررسی')
        ))
    );
    const isCheckingPurchase = isCoursePurchase && !isReviewOrPending && (
        isAwaitingCheckoutResult || ['checking', 'activating', 'paymentPending', 'unknown'].includes(checkout.phase) ||
        (status === 'success' && ['incomplete', 'paymentPending', 'unknown'].includes(checkout.phase))
    );
    const isVerifiedCourse = isCoursePurchase && checkout.phase === 'completed';
    // سفارش دارای کالای فیزیکی (فقط‌کالا یا مختلط) متن کلی و بی‌طرف می‌گیرد؛ فقط‌دوره متن دوره‌محور فعلی را نگه می‌دارد
    const normalizeEntryType = (entry) =>
        String(entry?.itemType || entry?.type || '').trim().toLowerCase().replace(/_/g, '');
    const isPhysicalEntry = (entry) =>
        normalizeEntryType(entry) === 'product' || entry?.__component === 'order.product-order-item';
    const isChapterEntry = (entry) => {
        if (isPhysicalEntry(entry)) return false;
        const t = normalizeEntryType(entry);
        return t === 'coursechapter' || t === 'chapter';
    };
    const checkoutEntries = [
        ...(checkout.courses || []),
        ...(Array.isArray(checkout.receipts) ? checkout.receipts : [])
    ];
    const hasPhysicalItem = isCoursePurchase && checkoutEntries.some(isPhysicalEntry);
    const isProductOnly = hasPhysicalItem && checkoutEntries.every(isPhysicalEntry);
    const reviewNoticeText = useReviewNoticeText(isReviewOrPending);
    const courseMessage = checkout.phase === 'checking' ? (hasPhysicalItem ? 'در حال بررسی نتیجه خرید…' : 'در حال بررسی نتیجه خرید و فعال‌سازی دوره‌ها…')
        : checkout.phase === 'completed' ? (hasPhysicalItem ? 'خرید شما با موفقیت ثبت شد.' : 'خرید با موفقیت انجام شد و دسترسی همه دوره‌ها برای شما فعال است.')
        : checkout.phase === 'accessMissing' ? 'سابقه خرید در سامانه مالی وجود دارد، اما دسترسی دوره در حساب شما فعال نیست. برای بررسی و بازیابی دسترسی با پشتیبانی تماس بگیرید.'
        : checkout.phase === 'incomplete' ? (checkout.paid ? 'پرداخت یا شارژ ثبت شده است، اما خرید دوره تکمیل نشده است. وضعیت را از کیف نور و پشتیبانی پیگیری کنید.' : 'خرید دوره تکمیل نشده است. وضعیت را از حساب کاربری پیگیری کنید.')
        : checkout.phase === 'activating' ? (hasPhysicalItem ? 'پرداخت ثبت شد؛ در حال تکمیل سفارش هستیم.' : 'پرداخت ثبت شد؛ در حال فعال‌سازی دوره هستیم.')
        : isReviewOrPending ? reviewNoticeText
        : checkout.phase === 'paymentFailed' ? (status === 'cancel' ? 'پرداخت لغو شد؛ دوره خریداری نشده و سبد شما حفظ شده است.' : 'پرداخت تأیید نشد؛ دوره خریداری نشده و سبد شما حفظ شده است.')
        : 'در حال حاضر تأیید وضعیت خرید ممکن نیست. وضعیت را از کیف نور و حساب کاربری پیگیری کنید.';

    const isSuccess = isOrderVerificationPending ? false
        : isCoursePurchase ? isVerifiedCourse
        : isTopUp && topUpId ? (checkout.paid === true && checkout.phase === 'standalone') : status === 'success';
    const isCancel = !isOrderVerificationPending && (status === 'cancel' || (checkout.phase === 'paymentFailed' && status === 'cancel'));
    const isPendingTopUp = !isOrderVerificationPending && isTopUp && topUpId && !isCoursePurchase &&
        !['standalone', 'paymentFailed'].includes(checkout.phase) && (!['financialReview', 'pendingSync'].includes(checkout.phase) || checkout.paid === true);
    const isPending = !isOrderVerificationPending && !isSuccess && !isCancel && !isReviewOrPending && (
        isAwaitingCheckoutResult || (status === 'success'
            ? !['paymentFailed', 'accessMissing', 'financialReview', 'pendingSync', 'idle'].includes(checkout.phase)
            : (
                isCheckingPurchase ||
                isPendingTopUp ||
                ['checking', 'activating', 'paymentPending'].includes(checkout.phase)
            ))
    );
    const isFailed = !isOrderVerificationPending && !isSuccess && !isCancel && !isPending && !isReviewOrPending;

    // واکشی خودکار نام دوره‌های مفقود برای خریدهای فصلی
    useEffect(() => {
        const missingParentIds = [];
        const checkItem = (item) => {
            const isChapter = isChapterEntry(item);
            const parentId = item?.parentExternalId;
            const title = item?.title || item?.itemTitle || '';
            if (isChapter && parentId && !title.includes('(') && !remoteCourseTitles[parentId]) {
                missingParentIds.push(parentId);
            }
        };
        (checkout.courses || []).forEach(checkItem);
        (checkout.receipts || []).forEach(checkItem);

        if (missingParentIds.length === 0 || typeof fetch !== 'function') return;

        let active = true;
        fetch('/api/courses/catalog-lite')
            .then(res => res.ok ? res.json() : null)
            .then(json => {
                if (!active || !json?.data) return;
                const newTitles = {};
                for (const course of json.data) {
                    const docId = course.documentId || String(course.id);
                    if (missingParentIds.includes(docId) && course.title) {
                        newTitles[docId] = course.title;
                    }
                }
                if (Object.keys(newTitles).length > 0) {
                    setRemoteCourseTitles(prev => ({ ...prev, ...newTitles }));
                }
            })
            .catch(() => {});

        return () => { active = false; };
    }, [checkout.courses, checkout.receipts, remoteCourseTitles]);

    const resolveResultItemTitle = (course, receipt, defaultIdx) => {
        const isProduct = isPhysicalEntry(course) || isPhysicalEntry(receipt);
        const isChapter = !isProduct && (isChapterEntry(course) || isChapterEntry(receipt));

        const rawTitle = course?.title || receipt?.itemTitle || course?.externalItemId || `قلم ${defaultIdx + 1}`;

        if (!isChapter) {
            return rawTitle;
        }

        if (rawTitle.includes('(')) {
            return rawTitle;
        }

        const chapterKey = course?.externalItemId || receipt?.externalItemId;
        const parentKey = course?.parentExternalId || receipt?.parentExternalId;

        let courseName = (parentKey && remoteCourseTitles[parentKey]) ||
            (chapterKey && remoteCourseTitles[chapterKey]) || null;

        if (!courseName) {
            const remembered = getRememberedChapterCourse(chapterKey, parentKey);
            if (remembered?.courseTitle) {
                courseName = remembered.courseTitle;
            }
        }

        if (courseName) {
            return formatChapterDisplayTitle(courseName, rawTitle);
        }

        return rawTitle;
    };

    // ادغام لیست دوره‌ها و رسیدهای مالی در یک ساختار یکپارچه
    const courses = checkout.courses || [];
    const receipts = Array.isArray(checkout.receipts) ? checkout.receipts : [];
    const mergedItems = (() => {
        if (!isCoursePurchase) return [];
        if (courses.length === 0 && receipts.length === 0) return [];

        if (courses.length > 0) {
            const usedReceiptIds = new Set();
            const list = courses.map((course, idx) => {
                let matchedReceipt = receipts.find(r =>
                    !usedReceiptIds.has(r.purchaseId) &&
                    ((r.externalItemId && r.externalItemId === course.externalItemId) ||
                     (r.itemTitle && course.title && r.itemTitle.trim() === course.title.trim()))
                );
                if (!matchedReceipt && receipts[idx] && !usedReceiptIds.has(receipts[idx].purchaseId)) {
                    matchedReceipt = receipts[idx];
                }
                if (matchedReceipt && matchedReceipt.purchaseId) {
                    usedReceiptIds.add(matchedReceipt.purchaseId);
                }
                return {
                    id: course.externalItemId || matchedReceipt?.purchaseId || `item-${idx}`,
                    title: resolveResultItemTitle(course, matchedReceipt, idx),
                    course,
                    receipt: matchedReceipt || null,
                };
            });

            receipts.forEach((r, idx) => {
                if (!usedReceiptIds.has(r.purchaseId)) {
                    list.push({
                        id: r.purchaseId || `receipt-${idx}`,
                        title: resolveResultItemTitle(null, r, list.length + idx),
                        course: null,
                        receipt: r,
                    });
                }
            });
            return list;
        }

        return receipts.map((r, idx) => ({
            id: r.purchaseId || `receipt-${idx}`,
            title: resolveResultItemTitle(null, r, idx),
            course: null,
            receipt: r,
        }));
    })();

    // باز/بسته بودن سطرهای آکاردئونی (پیش‌فرض: برای ۱ آیتم باز، برای بیش از ۱ آیتم بسته)
    const [expandedItems, setExpandedItems] = useState({});

    useEffect(() => {
        setMounted(true);
    }, []);

    useEffect(() => {
        if (mergedItems.length === 1) {
            setExpandedItems({ [mergedItems[0].id]: true });
        }
    }, [mergedItems.length, mergedItems[0]?.id]);

    const toggleItem = (id) => {
        setExpandedItems(prev => ({
            ...prev,
            [id]: !prev[id]
        }));
    };

    const handleCopy = (text, key = 'default') => {
        if (!text) return;
        if (navigator?.clipboard?.writeText) {
            navigator.clipboard.writeText(text);
        }
        setCopiedKey(key);
        setTimeout(() => setCopiedKey(null), 2000);
    };

    // محاسبه جمع مبالغ اقلام
    const totalPaidInNoor = mergedItems.reduce((acc, item) => {
        const val = item.receipt?.finalAmountInNoor;
        return val != null ? acc + Number(val) : acc;
    }, 0);
    const hasTotalPrice = mergedItems.some(item => item.receipt?.finalAmountInNoor != null);

    const getItemStatusInfo = (item) => {
        const isProduct = isPhysicalEntry(item.course) || isPhysicalEntry(item.receipt);

        if (isFinancialReview) {
            return {
                label: 'در انتظار بررسی مالی',
                badgeClass: styles.pendingBadge
            };
        }

        if (isPendingSync) {
            return {
                label: 'در حال همگام‌سازی',
                badgeClass: styles.pendingBadge
            };
        }

        if (item.course) {
            const courseStatus = item.course.purchaseStatus;
            if (isProduct) {
                const orderRegistered = checkout.phase === 'completed' || courseStatus === 'Completed';
                const label = orderRegistered ? 'در حال آماده‌سازی' : isPending ? 'در حال بررسی…' : 'خریداری نشده';
                return {
                    label,
                    badgeClass: orderRegistered ? styles.successBadge : isPending ? styles.pendingBadge : styles.failedBadge
                };
            }
            if (courseStatus === 'Completed') {
                const label = item.receipt?.deliveryStatus === 'Delivered' ? 'دسترسی فعال شد' : 'فعال شد';
                return { label, badgeClass: styles.successBadge };
            }
            if (courseStatus === 'AccessMissing') {
                return { label: 'دسترسی فعال نیست؛ نیازمند پیگیری', badgeClass: styles.failedBadge };
            }
            if (courseStatus === 'Activating') {
                return { label: 'در حال فعال‌سازی', badgeClass: styles.pendingBadge };
            }
            if (courseStatus === 'DeliveryPending') {
                return { label: 'پرداخت ثبت شد؛ در حال فعال‌سازی', badgeClass: styles.pendingBadge };
            }
            if (courseStatus === 'PurchaseIncomplete') {
                return {
                    label: isPending ? 'در حال فعال‌سازی…' : 'خرید تکمیل نشده',
                    badgeClass: isPending ? styles.pendingBadge : styles.failedBadge
                };
            }
            if (courseStatus === 'NotPurchased') {
                return {
                    label: isPending ? 'در حال فعال‌سازی…' : 'خریداری نشده',
                    badgeClass: isPending ? styles.pendingBadge : styles.failedBadge
                };
            }
            return {
                label: isPending ? 'در حال فعال‌سازی…' : 'در حال بررسی',
                badgeClass: isPending ? styles.pendingBadge : styles.failedBadge
            };
        }

        if (item.receipt) {
            if (isProduct) {
                return { label: 'در حال آماده‌سازی', badgeClass: styles.successBadge };
            }
            const isDelivered = item.receipt.deliveryStatus === 'Delivered';
            return {
                label: isDelivered ? 'دسترسی فعال شد' : 'در انتظار فعال‌سازی',
                badgeClass: isDelivered ? styles.successBadge : styles.pendingBadge
            };
        }

        return {
            label: isPending ? 'در حال بررسی…' : 'ثبت شده',
            badgeClass: isSuccess ? styles.successBadge : isPending ? styles.pendingBadge : styles.failedBadge
        };
    };

    const paymentStatusBadgeClass = isSuccess ? styles.successBadge : (isOrderVerificationPending || isReviewOrPending || isPending) ? styles.pendingBadge : styles.failedBadge;
    const paymentStatusText = isOrderVerificationPending ? 'تأیید شده؛ نیازمند بررسی تکمیل سفارش'
        : isCoursePurchase ? (isVerifiedCourse ? (hasPhysicalItem ? 'خرید تأیید شد' : 'خرید و فعال‌سازی تأیید شد')
        : isFinancialReview ? 'در انتظار بررسی مالی'
        : isPendingSync ? 'در حال همگام‌سازی پرداخت'
        : isReviewOrPending ? 'در انتظار بررسی مالی'
        : checkout.phase === 'paymentFailed' ? (isCancel ? 'لغو شده توسط کاربر' : 'پرداخت تأیید نشد')
        : checkout.phase === 'activating' ? (hasPhysicalItem ? 'پرداخت ثبت شد؛ در حال تکمیل سفارش' : 'پرداخت ثبت شد؛ در حال فعال‌سازی')
        : checkout.paid ? 'پرداخت ثبت شد؛ خرید در حال پیگیری' : 'در حال پیگیری')
        : isPendingTopUp ? (checkout.paid === true ? 'پرداخت موفق؛ در حال فعال‌سازی' : 'در حال پیگیری')
        : isFinancialReview ? 'در انتظار بررسی مالی'
        : isPendingSync ? 'در حال همگام‌سازی'
        : isReviewOrPending ? 'در انتظار بررسی مالی'
        : isSuccess ? 'تایید شده و موفق' : isCancel ? 'لغو شده توسط کاربر' : 'ناموفق';

    if (!mounted) {
        return (
            <div className={styles.loadingWrapper}>
                <div className={styles.spinner} />
                <p>در حال پردازش و استعلام نتیجه تراکنش...</p>
            </div>
        );
    }

    if (batchCheckout.isProbing) {
        return (
            <div className={styles.loadingWrapper}>
                <div className={styles.spinner} />
                <p>در حال استعلام وضعیت خرید...</p>
            </div>
        );
    }

    if (batchCheckout.isBatchMode) {
        const bp = batchCheckout.phase;
        const batch = batchCheckout.batch;
        const isBatchSuccess = bp === 'completed';
        const isBatchPending = ['loading', 'preparing', 'awaiting_topup', 'finalizing', 'paid_syncing'].includes(bp);
        const isBatchReview = bp === 'review' || bp === 'paid_manual_review' || bp === 'unknown' || batchCheckout.pollingTimedOut && isBatchPending;
        const isBatchCancel = bp === 'cancelled';
        const isBatchReady = bp === 'ready';
        const isBatchExpired = bp === 'expired';
        const hasCreditKeptInWallet = Boolean(
            batch &&
            batch.status !== 'Paid' &&
            (batch.topUpStatus === 'Confirmed' || batch.isExceptionalConfirmation),
        );
        const cardTone = isBatchSuccess ? styles.success
            : isBatchCancel ? styles.cancel
            : (isBatchReview || isBatchReady || isBatchExpired) ? styles.financialReview
            : isBatchPending ? styles.pending
            : styles.failed;
        const batchOrders = batchCheckout.orders || [];
        const totalInNoor = batch?.quote?.totals?.priceInNoor ?? null;

        return (
            <div className={styles.resultPage}>
                <div className={styles.container}>
                    <div className={`${styles.card} ${cardTone}`}>
                        <div className={`${styles.iconWrapper} ${cardTone}`}>
                            {isBatchSuccess ? <CheckCircle2 size={44} />
                                : (isBatchReview || isBatchReady || isBatchExpired) ? <AlertTriangle size={44} />
                                : isBatchPending ? <Loader2 size={44} className={styles.spinIcon} />
                                : <XCircle size={44} />}
                        </div>

                        <h1 className={styles.title}>
                            {bp === 'unknown' || batchCheckout.pollingTimedOut && isBatchPending ? 'وضعیت پرداخت نیازمند پیگیری است'
                                : bp === 'loading' ? 'در حال بررسی وضعیت سفارش‌ها...'
                                : bp === 'preparing' ? 'در حال آماده‌سازی و رزرو اقلام...'
                                : bp === 'ready' ? 'پیشنهاد قیمت آماده تأیید است'
                                : bp === 'awaiting_topup' ? 'در انتظار تأیید پرداخت بانکی...'
                                : bp === 'finalizing' ? 'در حال ثبت نهایی سفارش‌ها...'
                                : bp === 'paid_syncing' ? 'پرداخت ثبت شد؛ در حال تکمیل سفارش‌ها'
                                : bp === 'paid_manual_review' ? 'پرداخت ثبت شد؛ نیازمند بررسی تکمیل سفارش'
                                : bp === 'completed' ? `${formatPrice(batchOrders.length)} سفارش شما با موفقیت ثبت شد`
                                : bp === 'cancelled' ? 'انصراف از خرید ثبت شد'
                                : bp === 'expired' ? 'مهلت رزرو اقلام به پایان رسید'
                                : bp === 'review' ? 'پرداخت در صف بررسی مالی'
                                : 'تکمیل سفارش‌ها انجام نشد'}
                        </h1>

                        {batchCheckout.errorMessage && (
                            <p className={styles.description}>{batchCheckout.errorMessage}</p>
                        )}

                        {hasCreditKeptInWallet && (
                            <div className={styles.batchDecisionBox} role="status" data-testid="batch-credit-kept">
                                <p className={styles.deductionAlertText}>
                                    اعتبار شارژشده در <strong>کیف پول نور</strong> شما محفوظ است و می‌توانید برای خرید جدید از آن استفاده کنید.
                                </p>
                            </div>
                        )}

                        {totalInNoor != null && (
                            <div className={styles.batchTotalSummary} data-testid="batch-total-summary">
                                <span className={styles.batchTotalLabel}>جمع کل فاکتور:</span>
                                <strong className={styles.batchTotalValue}>{formatPrice(totalInNoor)} نور</strong>
                            </div>
                        )}

                        {batchOrders.length > 0 && (
                            <div className={styles.batchOrdersList} data-testid="batch-paid-orders">
                                {batchOrders.map((order, idx) => (
                                    <div key={order.cartId || order.groupKey} className={styles.batchOrderCard}>
                                        <div className={styles.batchOrderHeader}>
                                            <span className={styles.batchOrderTitle}>
                                                سفارش {formatPrice(idx + 1)} — {order.isDigital ? order.originLabel : `ارسال از ${order.originLabel}`}
                                            </span>
                                            <span className={`${styles.badge} ${order.synchronized ? styles.successBadge : styles.pendingBadge}`}>
                                                {order.synchronized
                                                    ? 'ثبت و همگام شد'
                                                    : (bp === 'paid_manual_review' ? 'نیازمند بررسی' : 'در حال همگام‌سازی')}
                                            </span>
                                        </div>
                                        <div className={styles.batchOrderMeta}>
                                            <span>{formatPrice(order.itemCount)} قلم</span>
                                            {order.priceInNoor != null && (
                                                <span>مبلغ کل: {formatPrice(order.priceInNoor)} نور</span>
                                            )}
                                        </div>
                                        <Link
                                            href={`/profile/orders/${encodeURIComponent(`cart:${order.cartId}`)}`}
                                            className={styles.batchOrderLink}
                                        >
                                            مشاهده جزئیات سفارش
                                        </Link>
                                    </div>
                                ))}
                            </div>
                        )}

                        {(isBatchPending || bp === 'unknown' || bp === 'review' || batchCheckout.pollingTimedOut) && (
                            <div className={styles.batchDecisionActions}>
                                <button
                                    type="button"
                                    className={styles.secondaryButton}
                                    onClick={batchCheckout.refresh}
                                >
                                    <RotateCcw size={16} />
                                    به‌روزرسانی وضعیت
                                </button>
                            </div>
                        )}

                        {(bp === 'preparing' || bp === 'ready') && (
                            <div className={styles.batchDecisionActions}>
                                <button
                                    type="button"
                                    className={styles.secondaryButton}
                                    disabled={batchCheckout.isActionBusy}
                                    onClick={batchCheckout.cancelBatch}
                                >
                                    {batchCheckout.isActionBusy ? 'در حال انصراف...' : 'انصراف از این خرید'}
                                </button>
                            </div>
                        )}

                        <div className={styles.bottomActions}>
                            <Link href="/profile/orders" className={styles.primaryButton}>
                                <Receipt size={18} />
                                سفارش‌های من
                            </Link>
                            <div className={styles.textLinks}>
                                <Link href="/profile/wallet" className={styles.textLink}>
                                    کیف نور
                                </Link>
                                <span className={styles.textLinkDot}>•</span>
                                <Link href="/cart" className={styles.textLink}>
                                    {['review', 'unknown', 'awaiting_topup'].includes(bp) ? 'بازگشت به سبد و پرداخت مجدد' : 'سبد خرید'}
                                </Link>
                                <span className={styles.textLinkDot}>•</span>
                                <Link href="/" className={styles.textLink}>
                                    صفحه اصلی
                                </Link>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className={styles.resultPage}>
            <div className={styles.container}>
                <div className={`${styles.card} ${isSuccess ? styles.success : isCancel ? styles.cancel : (isOrderVerificationPending || isReviewOrPending) ? styles.financialReview : isPending ? styles.pending : styles.failed}`}>
                    
                    {/* آیکون وضعیت تراکنش */}
                    <div className={`${styles.iconWrapper} ${isSuccess ? styles.success : isCancel ? styles.cancel : (isOrderVerificationPending || isReviewOrPending) ? styles.financialReview : isPending ? styles.pending : styles.failed}`}>
                        {isSuccess ? (
                            <CheckCircle2 />
                        ) : isCancel || isOrderVerificationPending || isReviewOrPending ? (
                            <AlertTriangle />
                        ) : isPending ? (
                            <Loader2 className={styles.spinnerIcon} />
                        ) : (
                            <XCircle />
                        )}
                    </div>

                    {/* عنوان نتیجه */}
                    <h1 className={styles.title}>
                        {isOrderVerificationPending
                            ? 'پرداخت تأیید شده؛ نیازمند بررسی سفارش'
                            : isCoursePurchase
                            ? isVerifiedCourse ? (hasPhysicalItem ? 'خرید شما با موفقیت ثبت شد' : 'خرید موفق؛ دوره‌ها فعال شدند') : isSinglePollingTimedOut ? 'وضعیت پرداخت نیازمند پیگیری است' : isFinancialReview ? 'پرداخت در صف بررسی مالی قرار گرفت' : isPendingSync ? 'پرداخت در حال بررسی و همگام‌سازی است' : isReviewOrPending ? 'پرداخت در صف بررسی مالی قرار گرفت' : isCheckingPurchase ? (hasPhysicalItem ? 'در حال بررسی نتیجه خرید…' : 'در حال بررسی و فعال‌سازی دوره‌ها…') : (hasPhysicalItem ? 'وضعیت خرید' : 'وضعیت خرید دوره')
                            : isSinglePollingTimedOut ? 'وضعیت پرداخت نیازمند پیگیری است'
                            : isFinancialReview ? 'پرداخت در صف بررسی مالی قرار گرفت'
                            : isPendingSync ? 'پرداخت در حال بررسی و همگام‌سازی است'
                            : isReviewOrPending ? 'پرداخت در صف بررسی مالی قرار گرفت'
                            : isPendingTopUp ? 'وضعیت پرداخت در حال بررسی است'
                            : isSuccess
                            ? 'پرداخت با موفقیت انجام شد'
                            : isCancel
                            ? 'پرداخت توسط شما لغو گردید'
                            : 'تراکنش پرداخت ناموفق بود'}
                    </h1>

                    {/* پیام توضیحی */}
                    <p className={styles.description}>
                        {isOrderVerificationPending
                            ? (message || orderVerificationMessage)
                            : isCoursePurchase
                            ? courseMessage
                            : isReviewOrPending
                            ? reviewNoticeText
                            : isPendingTopUp
                            ? (checkout.paid === true
                                ? 'پرداخت با موفقیت ثبت شد؛ در حال تایید نهایی و فعال‌سازی دوره هستیم. لطفاً چند لحظه شکیبا باشید…'
                                : 'در حال بررسی نتیجه پرداخت هستیم. وضعیت را از حساب کاربری پیگیری کنید.')
                            : isSuccess
                            ? isTopUp
                                ? 'نور شارژشده به کیف نور شما اضافه شد.'
                                : 'سفارش شما با موفقیت در سیستم ثبت شد و دسترسی به دوره‌ها و خدمات خریداری‌شده فوراً برای حساب کاربری شما فعال گردید.'
                            : isCancel
                            ? 'فرایند پرداخت در درگاه بانکی سامان لغو شد. در صورت تمایل می‌توانید سفارش خود را مجدداً تکمیل فرمایید.'
                            : checkout.phase === 'paymentFailed' && ['pending_sync', 'financial_review'].includes(status)
                            ? 'پرداخت تأیید نشده است. اگر مبلغی کسر شده، وضعیت آن را از بانک یا پشتیبانی پیگیری کنید.'
                            : message || 'پرداخت تأیید نشده است. اگر مبلغی کسر شده، وضعیت آن را از بانک یا پشتیبانی پیگیری کنید.'}
                    </p>

                    {isPending && (
                        <div className={styles.pendingProgress}>
                            <div className={styles.pendingProgressBar} />
                            <span>{hasPhysicalItem ? 'در حال استعلام پرداخت…' : 'در حال استعلام پرداخت و فعال‌سازی دوره…'}</span>
                        </div>
                    )}

                    {isSinglePollingTimedOut && typeof checkout.refresh === 'function' && (
                        <div className={styles.batchDecisionActions}>
                            <button
                                type="button"
                                className={styles.secondaryButton}
                                onClick={checkout.refresh}
                            >
                                <RotateCcw size={16} />
                                به‌روزرسانی وضعیت
                            </button>
                        </div>
                    )}

                    {/* سرتیتر ساده و بدون کادر لیست اقلام سفارش */}
                    {isCoursePurchase && mergedItems.length > 0 && (
                        <div className={styles.itemsSectionHeader}>
                            <div className={styles.itemsSectionTitle}>
                                <span>اقلام سفارش</span>{' '}
                                <span className={styles.itemsCount}>(<span>{mergedItems.length.toLocaleString('fa-IR')} مورد</span>)</span>
                            </div>
                            {hasTotalPrice && (
                                <div className={styles.itemsTotalPaid}>
                                    <span className={styles.totalPaidLabel}>جمع کل پرداختی:</span>
                                    <span className={styles.totalPaidValue}>{totalPaidInNoor.toLocaleString('fa-IR')} نور</span>
                                </div>
                            )}
                        </div>
                    )}

                    {/* لیست یکپارچه و آکاردئونی اقلام سبد */}
                    {isCoursePurchase && mergedItems.length > 0 && (
                        <div className={styles.accordionContainer} aria-label="وضعیت اقلام سبد">
                            {mergedItems.map((item) => {
                                const isExpanded = Boolean(expandedItems[item.id]);
                                const statusInfo = getItemStatusInfo(item);
                                const isPhysical = isPhysicalEntry(item.course) || isPhysicalEntry(item.receipt);
                                const deliveryText = isPhysical
                                    ? 'در حال آماده‌سازی'
                                    : (item.receipt?.deliveryStatus === 'Delivered' ? 'دسترسی فعال شد' : (statusInfo.label || 'در انتظار فعال‌سازی'));
                                const itemPrice = item.receipt?.finalAmountInNoor;

                                return (
                                    <div
                                        key={item.id}
                                        className={`${styles.accordionItem} ${isExpanded ? styles.open : ''}`}
                                        aria-label={`رسید ${item.title}`}
                                    >
                                        {/* سطر جمع‌وجور خلاصه قلم */}
                                        <button
                                            type="button"
                                            className={styles.accordionHeader}
                                            onClick={() => toggleItem(item.id)}
                                            aria-expanded={isExpanded}
                                        >
                                            <div className={styles.accordionHeaderRight}>
                                                <span className={styles.accordionItemTitle}>{item.title}</span>
                                                {itemPrice != null && (
                                                    <span className={styles.accordionItemPrice}>
                                                        {Number(itemPrice).toLocaleString('fa-IR')} نور
                                                    </span>
                                                )}
                                            </div>
                                            <div className={styles.accordionHeaderLeft}>
                                                <span className={`${styles.badge} ${statusInfo.badgeClass}`}>
                                                    {statusInfo.label}
                                                </span>
                                                <span className={`${styles.chevron} ${isExpanded ? styles.expanded : ''}`}>
                                                    <ChevronDown size={18} />
                                                </span>
                                            </div>
                                        </button>

                                        {/* جزئیات کامل قلم به صورت کشویی */}
                                        {isExpanded && (
                                            <div className={styles.accordionBody}>
                                                <div className={styles.detailRow}>
                                                    <span className={styles.label}>
                                                        <Receipt size={15} />
                                                        شماره سفارش / شناسه خرید:
                                                    </span>
                                                    <span
                                                        className={styles.valueWithCopy}
                                                        onClick={() => handleCopy(item.receipt?.purchaseId || item.course?.externalItemId, `purchaseId-${item.id}`)}
                                                        title="برای کپی کلیک کنید"
                                                    >
                                                        <span className={styles.truncatedValue} dir="ltr">
                                                            {item.receipt?.purchaseId || item.course?.externalItemId}
                                                        </span>
                                                        {copiedKey === `purchaseId-${item.id}` ? <Check size={14} color="#34d399" /> : <Copy size={14} opacity={0.6} />}
                                                    </span>
                                                </div>

                                                {item.receipt?.baseAmountInNoor != null && (
                                                    <div className={styles.detailRow}>
                                                        <span className={styles.label}>مبلغ پایه:</span>
                                                        <span className={styles.value}>{Number(item.receipt.baseAmountInNoor).toLocaleString('fa-IR')} نور</span>
                                                    </div>
                                                )}

                                                {item.receipt?.discountAmountInNoor != null && item.receipt.discountAmountInNoor > 0 && (
                                                    <div className={styles.detailRow}>
                                                        <span className={styles.label}>مبلغ تخفیف:</span>
                                                        <span className={styles.value}>{Number(item.receipt.discountAmountInNoor).toLocaleString('fa-IR')} نور</span>
                                                    </div>
                                                )}

                                                {item.receipt?.couponCode && (
                                                    <div className={styles.detailRow}>
                                                        <span className={styles.label}>کد تخفیف:</span>
                                                        <span className={styles.value} dir="ltr">{item.receipt.couponCode}</span>
                                                    </div>
                                                )}

                                                {item.receipt?.finalAmountInNoor != null && (
                                                    <div className={styles.detailRow}>
                                                        <span className={styles.label}>مبلغ پرداختی:</span>
                                                        <span className={styles.value} style={{ fontWeight: 'bold' }}>
                                                            {Number(item.receipt.finalAmountInNoor || 0).toLocaleString('fa-IR')} نور
                                                        </span>
                                                    </div>
                                                )}

                                                {item.receipt?.purchasedAtUtc && (
                                                    <div className={styles.detailRow}>
                                                        <span className={styles.label}>زمان خرید:</span>
                                                        <span className={styles.value}>
                                                            {new Intl.DateTimeFormat('fa-IR', {
                                                                year: 'numeric',
                                                                month: 'long',
                                                                day: 'numeric',
                                                                hour: '2-digit',
                                                                minute: '2-digit'
                                                            }).format(new Date(item.receipt.purchasedAtUtc))}
                                                        </span>
                                                    </div>
                                                )}

                                                <div className={styles.detailRow}>
                                                    <span className={styles.label}>وضعیت تحویل:</span>
                                                    <span className={`${styles.badge} ${statusInfo.badgeClass}`}>
                                                        {deliveryText}
                                                    </span>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    )}

                    {/* پانویس رسید: مشخصات پرداخت و تراکنش به صورت سطرهای کلید-مقدار تمیز و کم‌ارتفاع */}
                    <div className={styles.receiptFooter}>
                        <div className={styles.receiptFooterHeader}>
                            <CreditCard size={16} />
                            <span>مشخصات پرداخت و تراکنش</span>
                        </div>
                        <div className={styles.receiptFooterGrid}>
                            {isTopUp && topUpId && (
                                <div className={styles.receiptRow}>
                                    <span className={styles.receiptLabel}>شناسه پرداخت:</span>
                                    <span
                                        className={styles.receiptValueWithCopy}
                                        onClick={() => handleCopy(topUpId, 'topUpId')}
                                        title="برای کپی کلیک کنید"
                                    >
                                        <span className={styles.truncateText} dir="ltr">{topUpId}</span>
                                        {copiedKey === 'topUpId' ? <Check size={14} color="#34d399" /> : <Copy size={14} opacity={0.6} />}
                                    </span>
                                </div>
                            )}

                            {orderId && (
                                <div className={styles.receiptRow}>
                                    <span className={styles.receiptLabel}>
                                        <Receipt size={14} />
                                        شناسه سفارش:
                                    </span>
                                    <span
                                        className={styles.receiptValueWithCopy}
                                        onClick={() => handleCopy(orderId, 'orderId')}
                                        title="برای کپی کلیک کنید"
                                    >
                                        <span className={styles.truncateText} dir="ltr">{orderId}</span>
                                        {copiedKey === 'orderId' ? <Check size={14} color="#34d399" /> : <Copy size={14} opacity={0.6} />}
                                    </span>
                                </div>
                            )}

                            {traceNo && (
                                <div className={styles.receiptRow}>
                                    <span className={styles.receiptLabel}>کد رهگیری بانک (TraceNo):</span>
                                    <span
                                        className={styles.receiptValueWithCopy}
                                        onClick={() => handleCopy(traceNo, 'traceNo')}
                                        title="برای کپی کلیک کنید"
                                    >
                                        <span className={styles.truncateText} dir="ltr">{traceNo}</span>
                                        {copiedKey === 'traceNo' ? <Check size={14} color="#34d399" /> : <Copy size={14} opacity={0.6} />}
                                    </span>
                                </div>
                            )}

                            {checkout.reviewCaseId && (
                                <div className={styles.receiptRow}>
                                    <span className={styles.receiptLabel}>کد پرونده رسیدگی مالی:</span>
                                    <span
                                        className={styles.receiptValueWithCopy}
                                        onClick={() => handleCopy(checkout.reviewCaseId, 'reviewCaseId')}
                                        title="برای کپی کلیک کنید"
                                    >
                                        <span className={styles.truncateText} dir="ltr">{checkout.reviewCaseId}</span>
                                        {copiedKey === 'reviewCaseId' ? <Check size={14} color="#34d399" /> : <Copy size={14} opacity={0.6} />}
                                    </span>
                                </div>
                            )}

                            <div className={styles.receiptRow}>
                                <span className={styles.receiptLabel}>درگاه پرداخت:</span>
                                <span className={styles.receiptValue} style={{ direction: 'rtl', fontFamily: 'inherit' }}>
                                    {isWalletPurchase ? 'کیف نور' : 'پرداخت الکترونیک سامان (سپ)'}
                                </span>
                            </div>

                            <div className={styles.receiptRow}>
                                <span className={styles.receiptLabel}>وضعیت پرداخت:</span>
                                <span className={`${styles.badge} ${paymentStatusBadgeClass}`}>
                                    {paymentStatusText}
                                </span>
                            </div>
                        </div>
                    </div>

                    {/* راهنمای کاربر */}
                    {isOrderVerificationPending ? (
                        <div className={styles.notice}>
                            {orderVerificationMessage} لطفاً شناسه سفارش و کد رهگیری بالا را برای پیگیری نگه دارید.
                        </div>
                    ) : isCoursePurchase ? (
                        <div className={styles.notice}>
                            {isVerifiedCourse ? (hasPhysicalItem ? 'وضعیت سفارش را از بخش «سفارش‌های من» پیگیری کنید.' : 'دوره را از بخش «دوره‌های من» مشاهده کنید.')
                                : isReviewOrPending ? reviewNoticeText
                                : checkout.phase === 'paymentFailed' ? 'سبد شما حفظ شده است؛ می‌توانید از سبد خرید دوباره اقدام کنید.'
                                : isCheckingPurchase && checkout.paid ? (hasPhysicalItem ? 'پرداخت شما با موفقیت ثبت شد؛ در حال تکمیل سفارش هستیم. لطفاً چند لحظه شکیبا باشید…' : 'پرداخت شما با موفقیت ثبت شد؛ در حال فعال‌سازی دسترسی دوره هستیم. لطفاً چند لحظه شکیبا باشید…')
                                : isCheckingPurchase ? 'نتیجه پرداخت هنوز قطعی نیست. وضعیت را از حساب کاربری پیگیری کنید.'
                                : 'برای پیگیری نتیجه، کیف نور و دوره‌های من را بررسی کنید.'}
                        </div>
                    ) : isPendingTopUp ? (
                        <div className={styles.notice}>
                            {checkout.paid === true
                                ? 'پرداخت شما ثبت شده است؛ در حال بررسی و فعال‌سازی دوره هستیم. لطفاً صفحه را نبندید و چند لحظه منتظر بمانید…'
                                : 'نتیجهٔ شارژ یا برگشت وجه هنوز قطعی نیست. وضعیت را از کیف نور و پشتیبانی پیگیری کنید.'}
                        </div>
                    ) : isSuccess ? (
                        <div className={styles.notice}>
                            {isTopUp
                                ? 'نتیجهٔ شارژ در کیف نور شما ثبت شد.'
                                : 'رسید پرداخت برای شما صادر شد. می‌توانید در پنل کاربری، سوابق سفارشات و محتوای دوره‌های خود را مشاهده و دریافت نمایید.'}
                        </div>
                    ) : isPending ? (
                        <div className={styles.notice}>
                            در حال بررسی نتیجه و فعال‌سازی دوره هستیم. لطفاً چند لحظه شکیبا باشید…
                        </div>
                    ) : isReviewOrPending ? (
                        <div className={styles.notice}>
                            {reviewNoticeText}
                        </div>
                    ) : (
                        <div className={styles.deductionAlertBox}>
                            <div className={styles.deductionAlertHeader}>
                                <AlertTriangle size={18} />
                                <strong>اگر مبلغ از حسابتان کسر شده ولی دسترسی فعال نشده است:</strong>
                            </div>
                            <p className={styles.deductionAlertText}>
                                وضعیت کسر یا برگشت وجه را از بانک یا پشتیبانی پیگیری کنید و شناسهٔ تراکنش را نگه دارید.
                            </p>
                        </div>
                    )}

                    {/* دکمه اقدام اصلی و لینک‌های متنی در انتهای کارت رسید */}
                    <div className={styles.bottomActions}>
                        {isOrderVerificationPending ? (
                            <>
                                <Link href="/profile/orders" className={styles.primaryButton}>
                                    <Receipt size={18} />
                                    سفارش‌های من
                                </Link>
                                <div className={styles.textLinks}>
                                    <Link href="/" className={styles.textLink}>
                                        صفحه اصلی
                                    </Link>
                                </div>
                            </>
                        ) : isCoursePurchase ? (
                            isSuccess ? (
                                isProductOnly ? (
                                    <>
                                        <Link href="/profile/orders" className={styles.primaryButton}>
                                            <Receipt size={18} />
                                            سفارش‌های من
                                        </Link>
                                        <div className={styles.textLinks}>
                                            <Link href="/profile/wallet" className={styles.textLink}>
                                                کیف نور
                                            </Link>
                                        </div>
                                    </>
                                ) : (
                                    <>
                                        <Link href="/profile/purchases" className={styles.primaryButton}>
                                            <GraduationCap size={18} />
                                            مشاهده خریدهای من
                                        </Link>
                                        <div className={styles.textLinks}>
                                            <Link href="/profile/orders" className={styles.textLink}>
                                                سفارش‌های من
                                            </Link>
                                            <span className={styles.textLinkDot}>•</span>
                                            <Link href="/profile/wallet" className={styles.textLink}>
                                                کیف نور
                                            </Link>
                                        </div>
                                    </>
                                )
                            ) : isReviewOrPending ? (
                                <>
                                    <div className={styles.actions}>
                                        <Link href="/cart" className={styles.primaryButton}>
                                            <RotateCcw size={18} />
                                            بازگشت به سبد و پرداخت مجدد
                                        </Link>
                                        <Link href="/profile/wallet" className={styles.secondaryButton}>
                                            <Wallet size={18} />
                                            کیف نور و حساب کاربری
                                        </Link>
                                    </div>
                                    <div className={styles.textLinks}>
                                        {!isProductOnly && (
                                            <>
                                                <Link href="/profile/purchases" className={styles.textLink}>
                                                    مشاهده خریدهای من
                                                </Link>
                                                <span className={styles.textLinkDot}>•</span>
                                            </>
                                        )}
                                        <Link href="/profile/orders" className={styles.textLink}>
                                            سفارش‌های من
                                        </Link>
                                        <span className={styles.textLinkDot}>•</span>
                                        <Link href="/" className={styles.textLink}>
                                            صفحه اصلی
                                        </Link>
                                    </div>
                                </>
                            ) : (
                                <>
                                    <Link href="/profile/wallet" className={styles.primaryButton}>
                                        <Wallet size={18} />
                                        کیف نور و حساب کاربری
                                    </Link>
                                    <div className={styles.textLinks}>
                                        {(checkout.phase === 'paymentFailed' || isPending && !checkout.paid) && (
                                            <>
                                                <Link href="/cart" className={styles.textLink}>
                                                    <RotateCcw size={15} />
                                                    بازگشت به سبد خرید و پرداخت مجدد
                                                </Link>
                                                <span className={styles.textLinkDot}>•</span>
                                            </>
                                        )}
                                        {!isProductOnly && (
                                            <>
                                                <Link href="/profile/purchases" className={styles.textLink}>
                                                    مشاهده خریدهای من
                                                </Link>
                                                <span className={styles.textLinkDot}>•</span>
                                            </>
                                        )}
                                        <Link href="/profile/orders" className={styles.textLink}>
                                            سفارش‌های من
                                        </Link>
                                    </div>
                                </>
                            )
                        ) : isSuccess ? (
                            isTopUp ? (
                                <>
                                    <Link href="/profile/wallet" className={styles.primaryButton}>
                                        <Wallet size={18} />
                                        کیف نور و حساب کاربری
                                    </Link>
                                    <div className={styles.textLinks}>
                                        <Link href="/" className={styles.textLink}>
                                            <Home size={15} />
                                            صفحه اصلی
                                        </Link>
                                    </div>
                                </>
                            ) : (
                                <>
                                    {orderId ? (
                                        <Link href={`/profile/orders/${orderId}`} className={styles.primaryButton}>
                                            مشاهده فاکتور سفارش
                                            <ArrowRight size={18} />
                                        </Link>
                                    ) : (
                                        <Link href="/profile/purchases" className={styles.primaryButton}>
                                            <GraduationCap size={18} />
                                            مشاهده خریدهای من
                                        </Link>
                                    )}
                                    <div className={styles.textLinks}>
                                        <Link href="/profile/purchases" className={styles.textLink}>
                                            خریدهای من
                                        </Link>
                                        <span className={styles.textLinkDot}>•</span>
                                        <Link href="/" className={styles.textLink}>
                                            صفحه اصلی
                                        </Link>
                                    </div>
                                </>
                            )
                        ) : isReviewOrPending ? (
                            <>
                                <div className={styles.actions}>
                                    <Link href="/cart" className={styles.primaryButton}>
                                        <RotateCcw size={18} />
                                        بازگشت به سبد و پرداخت مجدد
                                    </Link>
                                    <Link href="/profile/wallet" className={styles.secondaryButton}>
                                        <Wallet size={18} />
                                        کیف نور و حساب کاربری
                                    </Link>
                                </div>
                                <div className={styles.textLinks}>
                                    <Link href="/profile/purchases" className={styles.textLink}>
                                        خریدهای من
                                    </Link>
                                    <span className={styles.textLinkDot}>•</span>
                                    <Link href="/" className={styles.textLink}>
                                        صفحه اصلی
                                    </Link>
                                </div>
                            </>
                        ) : isPending ? (
                            <>
                                <Link href="/profile/wallet" className={styles.primaryButton}>
                                    <Wallet size={18} />
                                    کیف نور و حساب کاربری
                                </Link>
                                <div className={styles.textLinks}>
                                    {!checkout.paid && (
                                        <>
                                            <Link href="/cart" className={styles.textLink}>بازگشت به سبد و پرداخت مجدد</Link>
                                            <span className={styles.textLinkDot}>•</span>
                                        </>
                                    )}
                                    <Link href="/profile/purchases" className={styles.textLink}>
                                        خریدهای من
                                    </Link>
                                    <span className={styles.textLinkDot}>•</span>
                                    <Link href="/" className={styles.textLink}>
                                        صفحه اصلی
                                    </Link>
                                </div>
                            </>
                        ) : (
                            isTopUp ? (
                                <>
                                    <Link href="/profile/wallet" className={styles.primaryButton}>
                                        <Wallet size={18} />
                                        کیف نور و حساب کاربری
                                    </Link>
                                    <div className={styles.textLinks}>
                                        <Link href="/" className={styles.textLink}>
                                            صفحه اصلی
                                        </Link>
                                    </div>
                                </>
                            ) : (
                                <>
                                    <Link href="/cart" className={styles.primaryButton}>
                                        <RotateCcw size={18} />
                                        بازگشت به سبد خرید و پرداخت مجدد
                                    </Link>
                                    <div className={styles.textLinks}>
                                        <Link href="/" className={styles.textLink}>
                                            صفحه اصلی
                                        </Link>
                                    </div>
                                </>
                            )
                        )}

                        {/* پانویس پشتیبانی و تماس به صورت متن راهنمای ظریف */}
                        <p className={styles.supportHint}>
                            در صورت نیاز به راهنمایی{' '}
                            <Link href="/contact" className={styles.supportLink}>
                                با پشتیبانی تماس بگیرید
                            </Link>
                        </p>
                    </div>

                </div>
            </div>
        </div>
    );
}

export default function CheckoutResultPage() {
    return (
        <Suspense fallback={
            <div className={styles.loadingWrapper}>
                <div className={styles.spinner} />
                <p>در حال بارگذاری اطلاعات پرداخت...</p>
            </div>
        }>
            <CheckoutResultContent />
        </Suspense>
    );
}
