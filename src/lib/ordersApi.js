/**
 * Orders API - Server-side fetching & Course Access Verification
 * مرجع اصلی و متمرکز بررسی دسترسی کاربران به دوره‌ها و فصل‌ها بر پایه سفارش‌های Paid
 */
import { API_BASE_URL } from './api';
import { PAYMENT_METHOD, isOrderPaid } from './constants/orderConstants';
import { getPurchasedChapterId, getPurchasedChapterIds, isChapterOrderItem } from './courseAccessUtils';
import { dedupeCourses } from './courseDeduplication';

/**
 * تابع واحد و استاندارد برای بررسی دسترسی کاربر به دوره و فصل‌ها
 * منبع اصلی دسترسی = سفارش پرداخت‌شده (Paid Order)
 * منبع تکمیلی / Fallback = ثبت‌نام مستقیم در سشن یا پروفایل کاربر (user.courses)
 *
 * @param {string|number} userId - شناسه عددی کاربر در استراپی
 * @param {string|number} courseId - شناسه دوره
 * @param {string} courseSlug - اسلاگ دوره
 * @param {object} sessionUser - آبجکت کاربر در سشن (جهت بررسی fallback)
 * @returns {Promise<{ hasAccess: boolean, purchasedChapterIds: string[] }>}
 */
export async function checkCourseAccess(userId, courseId, courseSlug, sessionUser = null, courseRef = null) {
  if (!userId || !courseId) {
    return { hasAccess: false, purchasedChapterIds: [], activeCourseOrder: null };
  }

  const courseRecord = courseRef && typeof courseRef === 'object' ? courseRef : null;
  const courseDocumentId = courseRecord ? (courseRecord.documentId || null) : courseRef;

  let hasAccess = false;
  const purchasedChapterIds = [];
  let ordersList = [];
  let activeCourseOrder = null;

  const targetCourseId = String(courseId ?? '');
  const targetCourseSlug = String(courseSlug ?? '').toLowerCase();
  const targetCourseDocId = String(courseDocumentId ?? '').trim();

  // Helper برای بررسی انطباق دوره با id عددی، documentId یا slug
  const matchesCourse = (c) => {
    if (!c) return false;
    const cId = String(c.id ?? '');
    const cDocId = String(c.documentId ?? '');
    const cSlug = String(c.slug ?? '').toLowerCase();
    return (
      (targetCourseId && (cId === targetCourseId || cDocId === targetCourseId)) ||
      (targetCourseDocId && (cId === targetCourseDocId || cDocId === targetCourseDocId)) ||
      (targetCourseSlug && cSlug === targetCourseSlug)
    );
  };

  // 1. بررسی از سشن کاربر (در صورت وجود sessionUser)
  if (sessionUser) {
    if (Array.isArray(sessionUser.courses) && dedupeCourses(sessionUser.courses, { excludeDrafts: true }).some(matchesCourse)) {
      hasAccess = true;
    }
    if (
      Array.isArray(sessionUser.enrolledCourses) &&
      sessionUser.enrolledCourses.some(id => String(id) === targetCourseId || (targetCourseDocId && String(id) === targetCourseDocId))
    ) {
      hasAccess = true;
    }
    if (
      Array.isArray(sessionUser.enrolledCourseDocumentIds) &&
      targetCourseDocId &&
      sessionUser.enrolledCourseDocumentIds.some(docId => String(docId).trim() === targetCourseDocId)
    ) {
      hasAccess = true;
    }
    if (Array.isArray(sessionUser.enrolledSlugs) && targetCourseSlug && sessionUser.enrolledSlugs.some(s => String(s).toLowerCase() === targetCourseSlug)) {
      hasAccess = true;
    }
    if (Array.isArray(sessionUser.enrolledChapters)) {
      sessionUser.enrolledChapters.forEach(chId => purchasedChapterIds.push(String(chId)));
    }
    if (Array.isArray(sessionUser.enrolledChapterIntegrationIds)) {
      sessionUser.enrolledChapterIntegrationIds.forEach(chId => purchasedChapterIds.push(String(chId)));
    }
  }

  // 2. واکشی همزمان سفارش‌ها و رابطه دوره‌های کاربر از استراپی
  try {
    const STRAPI_TOKEN = process.env.STRAPI_API_TOKEN;
    const isNumericUserId = /^\d+$/.test(String(userId));

    const rawPhone = sessionUser?.phoneNumber || sessionUser?.phone;
    const phone = typeof rawPhone === 'string' && rawPhone.trim().length >= 10 ? rawPhone.trim() : null;
    const ordersUrl = isNumericUserId
      ? (phone
        ? `${API_BASE_URL}/api/orders?filters[$or][0][user][id][$eq]=${encodeURIComponent(userId)}&filters[$or][1][phone][$eq]=${encodeURIComponent(phone)}&pagination[pageSize]=100&sort[0]=createdAt:desc&populate[items][populate]=*`
        : `${API_BASE_URL}/api/orders?filters[user][id][$eq]=${encodeURIComponent(userId)}&pagination[pageSize]=100&sort[0]=createdAt:desc&populate[items][populate]=*`)
      : `${API_BASE_URL}/api/orders?filters[user][documentId][$eq]=${encodeURIComponent(userId)}&pagination[pageSize]=100&sort[0]=createdAt:desc&populate[items][populate]=*`;

    const userUrl = isNumericUserId
      ? `${API_BASE_URL}/api/users/${encodeURIComponent(userId)}?populate[courses][fields][0]=id&populate[courses][fields][1]=documentId&populate[courses][fields][2]=slug&populate[courses][fields][3]=publishedAt`
      : `${API_BASE_URL}/api/users?filters[documentId][$eq]=${encodeURIComponent(userId)}&populate[courses][fields][0]=id&populate[courses][fields][1]=documentId&populate[courses][fields][2]=slug&populate[courses][fields][3]=publishedAt`;

    const ordersRes = await fetch(ordersUrl, {
      headers: { 'Authorization': `Bearer ${STRAPI_TOKEN}` },
      cache: 'no-store'
    });

    // بررسی سفارش‌های استراپی
    if (ordersRes && ordersRes.ok && ordersRes.status !== 204) {
      try {
        const rawOrders = await ordersRes.text();
        const ordersData = rawOrders ? JSON.parse(rawOrders) : null;
        ordersList = ordersData?.data || [];

        for (const order of ordersList) {
          const isPaid = isOrderPaid(order);
          const items = order.items || order.attributes?.items || [];

          for (const item of items) {
            if (!item || typeof item !== 'object') continue;
            const rawItemType = String(item.itemType || item.type || '').trim().toLowerCase();
            if (rawItemType === 'product' || item.__component === 'order.product-order-item') continue;

            const itemCourseId = item.courseId != null ? String(item.courseId) : '';
            const itemDocId = item.courseDocumentId != null
              ? String(item.courseDocumentId)
              : (item.documentId != null ? String(item.documentId) : (item.externalCourseId != null ? String(item.externalCourseId) : ''));
            const itemParentDoc = item.parentExternalId != null ? String(item.parentExternalId) : '';
            const itemSlug = item.slug ? String(item.slug) : '';
            const fallbackCourseId = (!itemCourseId && item.id != null) ? String(item.id) : '';

            const isChapterItem = isChapterOrderItem(item);

            const matchesThisItem = (
              (targetCourseId && (itemCourseId === targetCourseId || itemDocId === targetCourseId || fallbackCourseId === targetCourseId)) ||
              (targetCourseDocId && (itemDocId === targetCourseDocId || itemParentDoc === targetCourseDocId || fallbackCourseId === targetCourseDocId)) ||
              (targetCourseSlug && itemSlug.toLowerCase() === targetCourseSlug) ||
              (isChapterItem && targetCourseSlug && itemSlug.startsWith(`${targetCourseSlug}-chapter-`)) ||
              (isChapterItem && targetCourseId && itemCourseId === targetCourseId)
            );

            if (!matchesThisItem) continue;

            if (isPaid) {
              // بررسی خرید کامل دوره (فقط در صورتی که قلم مربوط به فصل نباشد)
              if (!isChapterItem) {
                hasAccess = true;
              } else {
                const foundChapterIds = getPurchasedChapterIds([order], {
                  id: courseId,
                  slug: courseSlug,
                  documentId: courseDocumentId,
                  title: courseRecord?.title,
                  chapters: courseRecord?.chapters,
                });
                if (foundChapterIds.length > 0) {
                  purchasedChapterIds.push(...foundChapterIds);
                } else {
                  const chapterId = getPurchasedChapterId(item, courseId, courseSlug, courseDocumentId);
                  if (chapterId) purchasedChapterIds.push(chapterId);
                  const integrationId = item.integrationId || item.externalCourseId || item.chapterIntegrationId;
                  if (integrationId) purchasedChapterIds.push(String(integrationId));
                }
              }
            } else if (!activeCourseOrder) {
              const oStatus = String(order.orderStatus || order.attributes?.orderStatus || '').trim().toLowerCase();
              const pStatus = String(order.paymentStatus || order.attributes?.paymentStatus || '').trim().toLowerCase();
              const isRejected = pStatus === 'failed' || pStatus === 'rejected' || oStatus === 'canceled' || oStatus === 'cancelled' || oStatus === 'rejected';

              const paymentMethod = String(order.paymentMethod || order.attributes?.paymentMethod || '').trim().toLowerCase();
              if (!isRejected && paymentMethod === PAYMENT_METHOD.CARD_TO_CARD) {
                activeCourseOrder = {
                  orderId: order.id,
                  documentId: order.documentId || String(order.id),
                  orderStatus: oStatus,
                  paymentStatus: pStatus,
                  rejectionReason: order.rejectionReason || order.attributes?.rejectionReason || null,
                  isPendingVerification: pStatus === 'pending_verification',
                  isPendingPayment: pStatus === 'pending_payment',
                  isRejected: false,
                };
              }
            }
          }
        }
      } catch (err) {
        console.error('[course-access] error parsing orders:', err.message);
      }
    } else {
      console.error('[course-access] orders request failed:', ordersRes.status);
    }

    // 3. در صورت عدم احراز دسترسی از سفارش‌ها، بررسی مستقیم رابطه دوره‌های کاربر در استراپی (user.courses)
    if (!hasAccess) {
      try {
        const userRes = await fetch(userUrl, {
          headers: { 'Authorization': `Bearer ${STRAPI_TOKEN}` },
          cache: 'no-store'
        });
        if (userRes && userRes.ok && userRes.status !== 204) {
          const rawUser = await userRes.text();
          const userData = rawUser ? JSON.parse(rawUser) : null;
          const userObj = Array.isArray(userData) ? userData[0] : userData;
          if (userObj) {
            if (Array.isArray(userObj.courses) && dedupeCourses(userObj.courses, { excludeDrafts: true }).some(matchesCourse)) {
              hasAccess = true;
            }
            if (Array.isArray(userObj.enrolledChapters)) {
              userObj.enrolledChapters.forEach(chId => purchasedChapterIds.push(String(chId)));
            }
            if (Array.isArray(userObj.enrolledChapterIntegrationIds)) {
              userObj.enrolledChapterIntegrationIds.forEach(chId => purchasedChapterIds.push(String(chId)));
            }
          }
        }
      } catch (err) {
        console.error('[course-access] error fetching user courses:', err.message);
      }
    }
  } catch (error) {
    console.error('[course-access] error fetching orders or user courses:', error.message);
  }

  const uniqueChapterIds = [...new Set(purchasedChapterIds)];

  // ── لاگ دیباگ در حالت توسعه ────────────────────────────────────────────────
  if (process.env.NODE_ENV === 'development') {
    console.log("===== ACCESS DEBUG =====");
    console.log("USER ID:", userId);
    console.log("COURSE ID:", courseId);
    console.log("COURSE SLUG:", courseSlug);
    console.log("ORDERS FOUND:", ordersList.length);
    console.log("HAS ACCESS:", hasAccess);
    console.log("PURCHASED CHAPTERS:", uniqueChapterIds);
    console.log("========================");
  }

  return {
    hasAccess,
    purchasedChapterIds: uniqueChapterIds,
    activeCourseOrder: hasAccess ? null : activeCourseOrder,
  };
}

/**
 * تابع قدیمی جهت حفظ سازگاری ۱۰۰٪ با کدهای قبلی
 */
export async function getUserCoursePurchases(userId, courseId, courseSlug, sessionUser) {
  const { hasAccess, purchasedChapterIds } = await checkCourseAccess(userId, courseId, courseSlug, sessionUser);
  return {
    hasPurchasedServer: hasAccess,
    purchasedChapterIdsServer: purchasedChapterIds,
  };
}
