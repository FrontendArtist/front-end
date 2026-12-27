'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import { ChevronDown, BookOpen, Package } from 'lucide-react';
import { useAccountOrders } from '@/hooks/useAccountOrders';
import { fetchProfileCartData } from '@/lib/client/profileClientApi';
import { isOrderPaid } from '@/lib/constants/orderConstants';
import { findPurchasedCourseInCatalog, resolvePurchasedCourseHref, resolvePurchasedCourseTitle } from '@/lib/courseTitleUtils';
import { isChapterOrderItem } from '@/lib/courseAccessUtils';
import { dedupeCourses } from '@/lib/courseDeduplication';
import CardSkeletonHorizontal from '@/components/ui/Skeleton/CardSkeletonHorizontal';
import PriceWithHint from '@/components/ui/PriceWithHint/PriceWithHint';
import StatusMessage from '@/components/ui/StatusMessage/StatusMessage';
import styles from './PurchasesList.module.scss';

export default function PurchasesList() {
    const { orders, isLoading, error, fetchOrders, hasFetched } = useAccountOrders();
    const { data: session, status: sessionStatus } = useSession();
    const [profileCourses, setProfileCourses] = useState([]);
    const [courseCatalog, setCourseCatalog] = useState([]);
    const [refreshAttempt, setRefreshAttempt] = useState(0);
    const [expandedSections, setExpandedSections] = useState({ courses: true, products: true });
    const userId = sessionStatus === 'authenticated' ? session?.user?.id : null;

    const toggleSection = (sectionKey) => {
        setExpandedSections(prev => ({
            ...prev,
            [sectionKey]: !prev[sectionKey]
        }));
    };

    useEffect(() => {
        fetchOrders(true);
    }, [fetchOrders]);

    const loadProfileCourses = useCallback(() => {
        if (!userId) return Promise.resolve();
        return fetchProfileCartData(true, userId, 'courses')
            .then(data => {
                if (Array.isArray(data?.courses)) {
                    setProfileCourses(data.courses);
                }
            })
            .catch(() => { });
    }, [userId]);

    // واکشی پروفایل برای اطمینان از دریافت تازه‌ترین لیست دوره‌ها (شامل خریدهای انجام‌شده با نور)
    useEffect(() => {
        loadProfileCourses();
    }, [loadProfileCourses]);

    // تحویل خرید در Strapi/بای‌مانی کمی بعد از پرداخت ثبت می‌شود؛ تا چند ثانیه دوباره تلاش می‌کنیم.
    const hasLoadedPurchases = profileCourses.length > 0 || orders.some(order => {
        if (!isOrderPaid(order)) return false;
        const items = order.attributes?.items || order.items;
        return Array.isArray(items) && items.some(item => {
            const rawType = String(item?.itemType || item?.type || '').trim().toLowerCase().replace(/_/g, '');
            if (rawType === 'product' || item?.__component === 'order.product-order-item') return false;
            const hasIdentity = Boolean(
                item?.documentId || item?.courseId || item?.slug || item?.id ||
                item?.integrationId || item?.chapterId || item?.title || item?.courseTitle
            );
            return hasIdentity && (
                rawType === 'course' ||
                rawType === 'chapter' ||
                rawType === 'coursechapter' ||
                item?.__component === 'order.course-order-item' ||
                isChapterOrderItem(item)
            );
        });
    });
    // فقط وقتی سفارشی وجود دارد ولی هنوز خریدش نمایش‌پذیر نیست منتظر تحویل می‌مانیم؛
    // کاربر بدون هیچ سفارشی چیزی برای انتظار ندارد.
    const isAwaitingDelivery = Boolean(userId) && hasFetched && orders.length > 0 && !hasLoadedPurchases;
    const isRetrying = isAwaitingDelivery && refreshAttempt < 3;
    useEffect(() => {
        if (!isRetrying) return;
        const delays = [2500, 5000, 9000];
        const timer = setTimeout(() => {
            fetchOrders(true);
            loadProfileCourses();
            setRefreshAttempt(attempt => attempt + 1);
        }, delays[refreshAttempt]);
        return () => clearTimeout(timer);
    }, [isRetrying, refreshAttempt, fetchOrders, loadProfileCourses]);

    useEffect(() => {
        let isMounted = true;
        fetch('/api/courses/catalog-lite')
            .then(res => (res.ok ? res.json() : null))
            .then(json => {
                if (isMounted && Array.isArray(json?.data)) {
                    setCourseCatalog(json.data);
                }
            })
            .catch(() => { });
        return () => {
            isMounted = false;
        };
    }, []);

    if (isLoading || (sessionStatus === 'loading' && !hasFetched)) {
        return (
            <div className={styles.purchases__loading}>
                <CardSkeletonHorizontal />
                <CardSkeletonHorizontal />
                <CardSkeletonHorizontal />
            </div>
        );
    }

    if (error) {
        return (
            <div className={styles.purchases__error}>
                <p>{error}</p>
            </div>
        );
    }

    // ⚠️ فقط سفارشاتی که پرداخت آنها قطعی و تأیید شده است در خریدهای من نمایش داده می‌شوند
    const paidOrders = orders.filter(isOrderPaid);

    const courseRows = [];
    const productRows = [];
    const seenRowKeys = new Set();

    const pushRow = (item, fallbackKey, orderMeta = null) => {
        if (!item || typeof item !== 'object') return;

        const rawType = String(item.itemType || item.type || '').trim().toLowerCase().replace(/_/g, '');
        const isProduct = rawType === 'product' || item.__component === 'order.product-order-item';
        const isChapter = !isProduct && isChapterOrderItem(item);
        const isCourseItem = !isProduct && (
            isChapter ||
            item.__component === 'order.course-order-item' ||
            rawType === 'course' ||
            rawType === 'coursechapter'
        );
        // اقلام بای‌مانی اسلاگ ندارند و ردیف‌های پروفایل دارند؛ برای یکی‌شدن کلید یک دوره،
        // هویت دوره (نه فصل) از documentId کاتالوگ گرفته می‌شود.
        const catalogDocumentId = isCourseItem && !isChapter
            ? findPurchasedCourseInCatalog(item, courseCatalog)?.documentId
            : null;
        const identity = catalogDocumentId || item.integrationId || item.chapterId || item.slug ||
            item.courseSlug || item.courseDocumentId || item.documentId || item.courseId || item.id;

        // ردیف‌های خلاصهٔ سفارش بای‌مانی که نه هویت دارند و نه عنوان، قابل نمایش یا لینک‌دهی نیستند.
        if (!identity && !item.title && !item.courseTitle) return;

        const rowKey = `${isChapter ? 'chapter' : isCourseItem ? 'course' : 'product'}:${identity || fallbackKey}`;

        if (seenRowKeys.has(rowKey)) {
            if (!isCourseItem) {
                const existingProduct = productRows.find(row => row.__key === rowKey);
                if (existingProduct) {
                    existingProduct.quantity = (existingProduct.quantity || 1) + (item.quantity || 1);
                }
            }
            return;
        }
        seenRowKeys.add(rowKey);

        const row = {
            ...item,
            __key: rowKey,
            __isChapter: isChapter,
            __orderDate: orderMeta?.date || item.purchasedAtUtc || item.createdAt || null,
            __orderNumber: orderMeta?.orderNumber || null,
        };
        (isCourseItem ? courseRows : productRows).push(row);
    };

    paidOrders.forEach((order, orderIndex) => {
        const items = order.attributes?.items || order.items;
        if (!Array.isArray(items)) return;
        const orderMeta = {
            date: order.attributes?.createdAt || order.createdAt || order.purchasedAtUtc || null,
            orderNumber: order.attributes?.orderNumber || order.orderNumber || null,
        };
        items.forEach((item, itemIndex) => {
            pushRow(item, `${order.documentId || order.id || orderIndex}-${itemIndex}`, orderMeta);
        });
    });

    // دوره‌های کاربر از سشن و پروفایل (شامل خریدهایی که هنوز سفارش قابل‌نمایش ندارند)
    const rawUserCourses = dedupeCourses([
        ...(Array.isArray(session?.user?.courses) ? session.user.courses : []),
        ...(Array.isArray(profileCourses) ? profileCourses : [])
    ], { excludeDrafts: true });

    rawUserCourses.forEach(uc => {
        if (!uc) return;
        pushRow({
            id: uc.id,
            documentId: uc.documentId,
            courseId: uc.id,
            title: uc.title,
            courseTitle: uc.title,
            slug: uc.slug,
            courseSlug: uc.slug,
            price: uc.price,
            isFree: uc.isFree,
            type: 'course',
            __component: 'order.course-order-item'
        }, `profile:${uc.id || uc.documentId || uc.slug}`);
    });

    const courses = courseRows;
    const products = productRows;

    const renderItem = (item, isCourse) => {
        const isChapter = Boolean(item.__isChapter);
        const itemKey = item.__key || item.documentId || item.id || item.slug;
        const itemUrl = isCourse
            ? resolvePurchasedCourseHref(item, courseCatalog)
            : (item.slug ? `/product/${item.slug}` : '');
        const displayTitle = isCourse
            ? resolvePurchasedCourseTitle(item, courseCatalog)
            : (item.title || '');
        const isFreeItem = item.isFree || item.price === 0;
        const typeLabel = isChapter ? 'فصل آموزشی' : isCourse ? 'دوره آموزشی' : 'محصول فیزیکی';

        return (
            <div key={itemKey} className={styles.itemCard}>
                <div className={styles.itemHeader}>
                    <div className={styles.itemInfoGroup}>
                        <div className={styles.itemIcon}>
                            {isCourse ? <BookOpen size={22} /> : <Package size={22} />}
                        </div>

                        <div className={styles.itemSummary}>
                            <h4 className={styles.itemTitle}>
                                {displayTitle || (isCourse ? 'دوره آموزشی' : 'محصول')}
                            </h4>
                            <div className={styles.itemMeta}>
                                <span className={styles.typeBadge}>{typeLabel}</span>
                                <span className={styles.priceInline}>
                                    {isFreeItem ? 'رایگان' : <PriceWithHint price={item.price} size="sm" hideHint={true} />}
                                </span>
                                {!isCourse && (item.quantity || 1) > 1 && (
                                    <span className={styles.qtyBadge}>
                                        تعداد: {(item.quantity || 1).toLocaleString('fa-IR')}
                                    </span>
                                )}
                            </div>
                        </div>
                    </div>

                    <div className={styles.itemHeaderActions}>
                        {itemUrl ? (
                            <Link href={itemUrl} className={styles.viewBtn}>
                                مشاهده
                            </Link>
                        ) : (
                            <span
                                className={`${styles.viewBtn} ${styles.viewBtnDisabled}`}
                                aria-disabled="true"
                            >
                                —
                            </span>
                        )}
                    </div>
                </div>
            </div>
        );
    };

    return (
        <div className={styles.purchases}>
            <h2 className={styles.purchases__title}>خریدهای من</h2>

            {courses.length === 0 && products.length === 0 ? (
                <StatusMessage
                    variant="empty"
                    icon="products"
                    size="sm"
                    title={isRetrying ? 'در حال به‌روزرسانی فهرست خریدها…' : 'خریدی ثبت نشده است'}
                    description={isRetrying ? undefined : 'شما تاکنون محصول یا دوره‌ای خریداری نکرده‌اید.'}
                />
            ) : (
                <>
                    {courses.length > 0 && (
                        <div className={styles.purchases__section}>
                            <button
                                type="button"
                                className={styles.purchases__sectionToggle}
                                onClick={() => toggleSection('courses')}
                                aria-expanded={expandedSections.courses}
                            >
                                <h3 className={styles.purchases__sectionTitle}>
                                    دوره‌های آموزشی ({courses.length})
                                </h3>
                                <span className={`${styles.sectionChevron} ${expandedSections.courses ? styles.sectionChevronOpen : ''}`}>
                                    <ChevronDown size={18} />
                                </span>
                            </button>
                            {expandedSections.courses && (
                                <div className={styles.itemsList}>
                                    {courses.map((course) => renderItem(course, true))}
                                </div>
                            )}
                        </div>
                    )}

                    {products.length > 0 && (
                        <div className={styles.purchases__section}>
                            <button
                                type="button"
                                className={styles.purchases__sectionToggle}
                                onClick={() => toggleSection('products')}
                                aria-expanded={expandedSections.products}
                            >
                                <h3 className={styles.purchases__sectionTitle}>
                                    محصولات فیزیکی ({products.length})
                                </h3>
                                <span className={`${styles.sectionChevron} ${expandedSections.products ? styles.sectionChevronOpen : ''}`}>
                                    <ChevronDown size={18} />
                                </span>
                            </button>
                            {expandedSections.products && (
                                <div className={styles.itemsList}>
                                    {products.map((product) => renderItem(product, false))}
                                </div>
                            )}
                        </div>
                    )}
                </>
            )}
        </div>
    );
}
