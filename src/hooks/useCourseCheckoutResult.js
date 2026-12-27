import { getCourseCart, purchaseCourseCart } from '@/lib/courseCartApi';
import { useCallback, useEffect, useState, useRef } from 'react';
import { useSession } from 'next-auth/react';
import { getCourseCheckout, getTopUpCheckout, getCurrentCourseAccess } from '@/lib/courseCheckoutApi';
import { getMyCoursePurchases, getCoursePurchaseReceipt } from '@/lib/byeMoneyApi';
import { triggerLightUpdate } from '@/store/useLightStore';
import { invalidateProfileCache } from '@/lib/client/profileClientApi';
import { useCartStore } from '@/store/useCartStore';
import { useOrdersStore } from '@/store/useOrdersStore';
import { getCartItemExternalId } from '@/lib/cartItemIdentity';

function normalizeLineItemType(item) {
    return String(item?.itemType || item?.type || '').trim().toLowerCase().replace(/_/g, '');
}

function isProductLineItem(item) {
    return normalizeLineItemType(item) === 'product';
}

function isChapterLineItem(item) {
    const t = normalizeLineItemType(item);
    return t === 'coursechapter' || t === 'chapter';
}

export default function useCourseCheckoutResult(courseId, topUpId, requestedCartId = null, urlStatus = null) {
    const { data: session, status } = useSession();
    const [result, setResult] = useState({
        phase: 'checking',
        courses: [],
        receipts: [],
        isUnderReview: false,
        reviewCaseId: null,
        reviewReasonCode: null
    });
    const [reloadToken, setReloadToken] = useState(0);
    const refresh = useCallback(() => {
        setReloadToken(n => n + 1);
    }, []);
    const purchasingRef = useRef(new Set());
    const paidEvidenceRef = useRef(null);
    const jwt = session?.user?.jwt;
    const userId = session?.user?.id;
    const cartId = requestedCartId;
    useEffect(() => {
        const evidenceKey = JSON.stringify([userId, topUpId, cartId, courseId]);
        if (paidEvidenceRef.current?.key !== evidenceKey) {
            paidEvidenceRef.current = { key: evidenceKey, paid: false };
        }
        const evidence = paidEvidenceRef.current;
        if (!courseId && !topUpId && !cartId) {
            setResult({
                phase: 'idle',
                courses: [],
                receipts: [],
                isUnderReview: false,
                reviewCaseId: null,
                reviewReasonCode: null
            });
            return;
        }
        if (urlStatus === 'financial_review') {
            setResult({
                phase: 'financialReview',
                paid: evidence.paid,
                courses: [],
                receipts: [],
                isUnderReview: true,
                reviewCaseId: null,
                reviewReasonCode: null
            });
        }
        if (urlStatus === 'pending_sync') {
            setResult({
                phase: 'pendingSync',
                paid: evidence.paid,
                courses: [],
                receipts: [],
                isUnderReview: false,
                reviewCaseId: null,
                reviewReasonCode: null
            });
        }
        if (urlStatus === 'cancel') {
            setResult({
                phase: 'paymentFailed',
                courses: [],
                receipts: [],
                isUnderReview: false,
                reviewCaseId: null,
                reviewReasonCode: null
            });
            return;
        }
        if (!jwt) {
            if (status !== 'loading') setResult({
                phase: 'unknown',
                paid: evidence.paid,
                courses: [],
                receipts: [],
                isUnderReview: false,
                reviewCaseId: null,
                reviewReasonCode: null
            });
            return;
        }
        let timer;
        let checks = 0;
        let knownCourses = [];
        let knownReceipts = [];
        let resolvedCartId = cartId;
        const controller = new AbortController();
        const check = async () => {
            let next;
            try {
                let data;
                if (topUpId) {
                    data = await getTopUpCheckout(topUpId, jwt, controller.signal);
                    if (controller.signal.aborted) return;
                    evidence.paid = data.topUpStatus === 'Confirmed';
                    resolvedCartId = data.cartId || null;
                    if (resolvedCartId) {
                        const currentCart = await getCourseCart(resolvedCartId, jwt, controller.signal);
                        if (currentCart.topUpRequestId === topUpId) {
                            data = currentCart;
                        } else {
                            // شارژ قبلی نباید نتیجه یا اقلام خرید جایگزین‌شده را مصرف کند.
                            resolvedCartId = null;
                            data = { ...data, courses: [] };
                        }
                    }
                } else {
                    data = resolvedCartId ? await getCourseCart(resolvedCartId, jwt, controller.signal)
                        : await getCourseCheckout(courseId, jwt, controller.signal);
                }
                if (controller.signal.aborted) return;
                const isFinancialReview = !['Rejected', 'ManuallyRefunded', 'Confirmed'].includes(data?.topUpStatus) && Boolean(
                    data?.isUnderReview ||
                    data?.IsUnderReview ||
                    data?.topUpStatus === 'Unresolved' ||
                    data?.topUpStatus === 'UnderReview'
                );
                const reviewCaseId = data?.reviewCaseId || data?.ReviewCaseId || null;
                const reviewReasonCode = data?.reviewReasonCode || data?.ReviewReasonCode || null;

                // نهایی‌سازی شارژ درگاهی با پردازشگر سرور و نسخهٔ رزرو انجام می‌شود.
                if (!topUpId && resolvedCartId && !['pending_sync', 'financial_review', 'failed', 'unknown'].includes(urlStatus) && (data?.status === 'AwaitingTopUp' || data?.status === 'Ready') && data?.topUpStatus === 'Confirmed' && !isFinancialReview) {
                    if (!purchasingRef.current.has(resolvedCartId)) {
                        purchasingRef.current.add(resolvedCartId);
                        try {
                            data = await purchaseCourseCart(resolvedCartId, jwt);
                        } catch {
                            // در صورت خطا در نهایی‌سازی، در چرخهٔ بعدی مجدداً استعلام و تلاش می‌شود
                            purchasingRef.current.delete(resolvedCartId);
                        }
                    }
                }
                if (controller.signal.aborted) return;
                // سبد بای‌مانی اقلام عام (items/externalItemId) دارد؛ شارژ قدیمی TopUpCheckout ذاتاً دوره‌ای است (courses/externalCourseId).
                let courses = resolvedCartId
                    ? (Array.isArray(data?.items) ? data.items : [])
                    : topUpId
                        ? (Array.isArray(data?.courses) ? data.courses.map(course => ({ ...course, externalItemId: course.externalCourseId })) : [])
                        : [{ externalItemId: courseId, purchaseStatus: data?.purchaseStatus }];
                const paid = resolvedCartId ? data.status === 'Paid' || data.topUpStatus === 'Confirmed' : topUpId ? data.topUpStatus === 'Confirmed' : courses.some(c => ['Completed', 'AccessMissing', 'Activating', 'DeliveryPending'].includes(c.purchaseStatus));
                evidence.paid = paid;
                // سابقهٔ تحویل مالی، دسترسی فعلی پس از حذف دستی در استرپی را ثابت نمی‌کند.
                if (courses.some(course => course.purchaseStatus === 'Completed' && !isProductLineItem(course))) {
                    const access = await getCurrentCourseAccess(userId, controller.signal);
                    if (controller.signal.aborted) {
                        return;
                    }
                    courses = courses.map(course => {
                        if (isProductLineItem(course) || course.purchaseStatus !== 'Completed') return course;
                        const isChapter = isChapterLineItem(course);
                        const hasAccess = isChapter
                            ? (access.hasChapterAccess ? access.hasChapterAccess(course.externalItemId, course.parentExternalId) : (access.has(course.externalItemId) || (course.parentExternalId && access.has(course.parentExternalId))))
                            : access.has(course.externalItemId);
                        return hasAccess ? course : { ...course, purchaseStatus: 'AccessMissing' };
                    });
                }
                knownCourses = courses;
                const digitalCourses = courses.filter(c => !isProductLineItem(c));
                const phase = isFinancialReview && !paid ? 'financialReview'
                    : resolvedCartId && data.status !== 'Paid' && data.topUpStatus === 'Unresolved' ? 'unknown'
                    : resolvedCartId && data.status !== 'Paid' && data.topUpStatus === 'Pending' ? 'paymentPending'
                    : resolvedCartId && data.status !== 'Paid' && ['Rejected', 'ManuallyRefunded'].includes(data.topUpStatus) ? 'paymentFailed'
                    : resolvedCartId && ['Failed', 'Expired'].includes(data.status) ? (data.topUpStatus === 'Confirmed' ? 'incomplete' : 'paymentFailed')
                    : topUpId && ['Rejected', 'ManuallyRefunded'].includes(data.topUpStatus) ? 'paymentFailed'
                    : resolvedCartId && data.status !== 'Paid' && paid ? 'activating'
                    : courses.length === 0 ? (paid ? 'standalone' : 'paymentPending')
                    : courses.some(c => c.purchaseStatus === 'AccessMissing') ? 'accessMissing'
                    : (paid && (digitalCourses.length === 0 || digitalCourses.every(c => c.purchaseStatus === 'Completed'))) ? 'completed'
                    : courses.some(c => ['Activating', 'DeliveryPending'].includes(c.purchaseStatus)) ? 'activating'
                    : paid ? 'incomplete' : 'paymentPending';

                // پس از موفقیت مالی، رسیدهای خریدهای بای‌مانی واکشی شوند
                if (paid && knownReceipts.length === 0 && jwt) {
                    try {
                        const purchasesRes = await getMyCoursePurchases({ jwt, page: 1, pageSize: 50, signal: controller.signal });
                        if (purchasesRes?.success && Array.isArray(purchasesRes.data?.items)) {
                            let matchingItems = [];
                            if (resolvedCartId) {
                                matchingItems = purchasesRes.data.items.filter(item => item.cartId === resolvedCartId);
                            }
                            if (matchingItems.length === 0 && courseId) {
                                matchingItems = purchasesRes.data.items.filter(item =>
                                    item.externalItemId === courseId ||
                                    courses.some(c => c.externalItemId === courseId)
                                );
                            }
                            if (matchingItems.length === 0 && (resolvedCartId || courseId)) {
                                matchingItems = purchasesRes.data.items.slice(0, Math.max(1, courses.length));
                            }
                            if (matchingItems.length > 0) {
                                const receiptPromises = matchingItems.map(item =>
                                    getCoursePurchaseReceipt({ jwt, purchaseId: item.purchaseId, signal: controller.signal })
                                );
                                const receiptResults = await Promise.all(receiptPromises);
                                knownReceipts = receiptResults
                                    .filter(r => r?.success && r.data)
                                    .map(r => r.data);
                            }
                        }
                    } catch {
                        // در صورت خطا یا انصراف، مانع ادامه کاربری نمی‌شود
                    }
                }

                next = {
                    phase,
                    courses,
                    paid,
                    receipts: knownReceipts,
                    isUnderReview: isFinancialReview,
                    reviewCaseId,
                    reviewReasonCode
                };
                // فقط قلمی حذف می‌شود که ثبت مالی آن در سرور تأیید شده است.
                const currentHydratedUserId = useCartStore.getState().hydratedUserId;
                for (const course of courses.filter(c => {
                    if (!userId || (currentHydratedUserId != null && String(currentHydratedUserId) !== String(userId))) return false;
                    if (isProductLineItem(c)) return resolvedCartId ? data.status === 'Paid' : paid;
                    return ['Completed', 'Activating', 'DeliveryPending'].includes(c.purchaseStatus);
                })) {
                    const matching = useCartStore.getState().items.filter(item => {
                        const itemExternalId = getCartItemExternalId(item);
                        return itemExternalId === course.externalItemId;
                    });
                    matching.forEach(item => useCartStore.getState().removeItem(item.id, item.type));
                }
                if (phase === 'completed') {
                    triggerLightUpdate();
                    invalidateProfileCache();
                    // کش سفارش‌ها باید پاک شود تا «دوره‌های من» و دسترسی فصل بلافاصله تازه شوند.
                    useOrdersStore.getState().invalidateOrders();
                }
            } catch {
                if (controller.signal.aborted) return;
                next = {
                    phase: 'unknown',
                    paid: evidence.paid,
                    courses: knownCourses,
                    receipts: knownReceipts,
                    isUnderReview: false,
                    reviewCaseId: null,
                    reviewReasonCode: null
                };
            }
            checks += 1;
            const needsChecking = !['completed', 'standalone', 'paymentFailed', 'accessMissing', 'financialReview', 'idle'].includes(next.phase) &&
                (next.phase !== 'unknown' || Boolean(topUpId || cartId));
            const keepChecking = needsChecking && checks < 15;
            setResult({ ...next, pollingTimedOut: needsChecking && !keepChecking });
            if (keepChecking) timer = setTimeout(check, 2000);
        };
        check();
        return () => { controller.abort(); clearTimeout(timer); };
    }, [courseId, topUpId, cartId, jwt, status, userId, urlStatus, reloadToken]);
    return { ...result, refresh };
}
