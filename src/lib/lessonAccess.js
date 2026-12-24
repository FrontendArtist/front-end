import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { checkCourseAccess } from '@/lib/ordersApi';
import { getDiscountedCoursePrice } from '@/lib/coursePricing';
import { isIranianPhoneNumber } from '@/lib/phoneUtils';

/**
 * شناسه‌های قابل‌مقایسهٔ فصلِ یک جلسه: شناسهٔ عددی و integrationId.
 * اقلام بای‌مانی فصل را با integrationId می‌شناسند، نه شمارهٔ ردیف دیتابیس.
 */
function getLessonChapterIdentityIds(course, chapterId) {
  const chapter = (Array.isArray(course?.chapters) ? course.chapters : [])
    .find(ch => String(ch.id) === String(chapterId));
  return [...new Set([chapterId, chapter?.integrationId]
    .filter(value => value != null)
    .map(String))];
}

function hasZeroPrice(price) {
  if (typeof price !== 'number' && typeof price !== 'string') return false;
  if (typeof price === 'string' && !price.trim()) return false;
  return Number(price) === 0;
}

/**
 * بررسی دسترسی خرید کاربر برای جلسات غیررایگان
 */
async function verifyAccess(session, lessonData, allowFree) {
  if (allowFree && lessonData.isFree) {
    return { allowed: true };
  }

  const role = String(session.user?.role?.type || session.user?.role || '').toLowerCase();
  const isAdmin = ['administrator', 'admin', 'mentor', 'استاد'].includes(role);
  if (isAdmin) {
    return { allowed: true };
  }

  const course = lessonData.course;
  if (!course) {
    return { allowed: false, error: 'دوره یافت نشد.' };
  }

  // بررسی وضعیت خرید از طریق تابع مرجع ordersApi
  const courseId = course.id;
  const courseSlug = course.slug;
  const { hasAccess, purchasedChapterIds } = await checkCourseAccess(
    session.user.id,
    courseId,
    courseSlug,
    session.user,
    course.documentId
  );

  // ۱. اگر کل دوره خریداری شده باشد
  if (hasAccess) {
    return { allowed: true };
  }

  // ۲. اگر جلسه داخل یک فصل خاص باشد و آن فصل خریداری شده باشد
  if (lessonData.chapterId) {
    const chapterIds = getLessonChapterIdentityIds(course, lessonData.chapterId);
    const hasChapter = (purchasedChapterIds || []).some(
      (chId) => chapterIds.includes(String(chId))
    );
    if (hasChapter) {
      return { allowed: true };
    }
  }

  // ۳. فال‌بک به دوره‌های ثبت‌نام‌شده در سشن کاربر
  const enrolledCourses = session.user?.enrolledCourses || [];
  const enrolledCourseDocumentIds = session.user?.enrolledCourseDocumentIds || [];
  const enrolledSlugs = session.user?.enrolledSlugs || [];
  const enrolledChapters = session.user?.enrolledChapters || [];
  const enrolledChapterUuids = Array.isArray(session.user?.enrolledChapterIntegrationIds)
    ? session.user.enrolledChapterIntegrationIds.map((u) => String(u).toLowerCase())
    : [];

  const isEnrolledInCourse =
    enrolledCourses.some((c) => String(c) === String(courseId) || (course.documentId && String(c) === String(course.documentId))) ||
    (course.documentId && enrolledCourseDocumentIds.some((d) => String(d) === String(course.documentId))) ||
    enrolledSlugs.some((s) => String(s) === String(courseSlug));

  if (isEnrolledInCourse) {
    return { allowed: true };
  }

  const chapterIntegrationId = lessonData.chapter?.integrationId;
  if (chapterIntegrationId && enrolledChapterUuids.includes(String(chapterIntegrationId).toLowerCase())) {
    return { allowed: true };
  }

  if (lessonData.chapterId) {
    const chapterIds = getLessonChapterIdentityIds(course, lessonData.chapterId);
    const enrolledChapterIds = [
      ...enrolledChapters,
      ...(session.user?.enrolledChapterIntegrationIds || []),
    ];
    const isEnrolledInChapter = enrolledChapterIds.some(
      (ch) => chapterIds.includes(String(ch))
    );
    if (isEnrolledInChapter) {
      return { allowed: true };
    }
  }

  return { allowed: false, error: 'شما این دوره یا فصل را خریداری نکرده‌اید.' };
}

// GET و HEAD باید در قیمت مؤثر، سشن و مالکیت دقیقاً یک تصمیم بگیرند.
export async function resolveAudioAccess(lessonData, suppliedSession = undefined, { allowFree = true } = {}) {
  if (allowFree && lessonData.isFree) return { allowed: true };
  const isFreeCourse = allowFree && hasZeroPrice(getDiscountedCoursePrice(lessonData.course));
  const hasInternationalPrice = Number(lessonData.course.internationalPrice) > 0;
  if (isFreeCourse && !hasInternationalPrice) return { allowed: true };

  const session = suppliedSession === undefined ? await getServerSession(authOptions) : suppliedSession;
  const user = session?.user;
  const usesInternationalPrice = hasInternationalPrice && Boolean(user?.is_foreigner ||
    (user?.phoneNumber && !isIranianPhoneNumber(user.phoneNumber)));
  if (isFreeCourse && !usesInternationalPrice) return { allowed: true };
  if (!user?.id) {
    return { allowed: false, status: 401, error: 'برای دسترسی به این فایل باید ابتدا وارد حساب کاربری خود شوید.' };
  }
  const access = await verifyAccess(session, lessonData, allowFree);
  return { ...access, status: access.allowed ? 200 : 403 };
}

