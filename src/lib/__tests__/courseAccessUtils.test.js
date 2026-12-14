/** @jest-environment node */
import { isChapterOrderItem, getPurchasedChapterId, getPurchasedChapterIds, isCoursePurchasedByUser, isCartItemPurchasedByUser, isChapterPurchasedByUser } from '../courseAccessUtils';
import { checkCourseAccess } from '../ordersApi';

const course = { id: 189, slug: 'az-khak-ta-aflak' };
const item = { id: 1824, courseId: 189, chapterId: 589, slug: 'az-khak-ta-aflak-chapter-589' };
const paid = items => ({ orderStatus: 'paid', paymentStatus: 'paid', items });

test.each([null, undefined, false, 'invalid', 42])('قلم نامعتبر %p مجوز نمی‌سازد', value => {
  expect(isChapterOrderItem(value)).toBe(false);
  expect(getPurchasedChapterId(value, course.id, course.slug)).toBeNull();
});

test.each([null, undefined, {}, 'invalid'])('فهرست نامعتبر %p متوقف نمی‌شود', orders => {
  expect(getPurchasedChapterIds(orders, course)).toEqual([]);
});

test.each([null, undefined, {}])('دوره نامعتبر %p مجوز نمی‌سازد', value => {
  expect(getPurchasedChapterIds([paid([item])], value)).toEqual([]);
});

test('اقلام خراب و سفارش خالی بدون خطا نادیده گرفته می‌شوند', () => {
  expect(getPurchasedChapterIds([null, paid(null), paid({}), paid([null, item])], course)).toEqual(['589']);
});

test('قالب واقعی کپی دیتابیس فقط شناسه فصل را برمی‌گرداند', () => {
  expect(getPurchasedChapterIds([paid([item])], course)).toEqual(['589']);
});

test('فصل دوره دیگر وارد دسترسی نمی‌شود', () => {
  expect(getPurchasedChapterIds([paid([{ ...item, courseId: 208, slug: 'seven-chakras-seven-bodies-chapter-605', chapterId: 605 }])], course)).toEqual([]);
});

test('اسلاگ معتبر، سفارش قدیمی با شناسه عددی قبلی دوره را حفظ می‌کند', () => {
  expect(getPurchasedChapterId({ ...item, courseId: 108 }, course.id, course.slug)).toBe('589');
});

test('قالب قدیمی صریح chapter- حفظ می‌شود', () => {
  expect(getPurchasedChapterId({ id: 'chapter-589', type: 'chapter', courseId: 189 }, course.id, course.slug)).toBe('589');
});

test('chapterId صریح بر id قالب قدیمی اولویت دارد', () => {
  expect(getPurchasedChapterId({ ...item, id: 'chapter-590' }, course.id, course.slug)).toBe('589');
});

test('id عددی بدون chapterId مجوز فصل نمی‌سازد', () => {
  expect(getPurchasedChapterId({ id: 589, type: 'chapter', courseId: 189 }, course.id, course.slug)).toBeNull();
});

test.each([0, -1, 'invalid', '589.5'])('شناسه فصل نامعتبر %p رد می‌شود', chapterId => {
  expect(getPurchasedChapterId({ ...item, chapterId }, course.id, course.slug)).toBeNull();
});

test('سفارش لغوشده، ناموفق و معلق دسترسی نمی‌دهد', () => {
  const orders = [
    { ...paid([item]), orderStatus: 'canceled' },
    { ...paid([item]), paymentStatus: 'failed' },
    { orderStatus: 'pending', paymentStatus: 'pending_payment', items: [item] },
  ];
  expect(getPurchasedChapterIds(orders, course)).toEqual([]);
});

test('شکل attributes سفارش قدیمی و حذف تکرار پشتیبانی می‌شوند', () => {
  expect(getPurchasedChapterIds([{ attributes: paid([item]) }, paid([item])], course)).toEqual(['589']);
});

test('محصول با اسلاگ مشابه دوره دسترسی فصل نمی‌دهد', () => {
  expect(getPurchasedChapterId({ ...item, type: 'product', __component: 'order.product-order-item' }, course.id, course.slug)).toBeNull();
});

test('بررسی واقعی سفارش سمت سرور با منطق مشترک صفحه هماهنگ است', async () => {
  const orders = [paid([item])];
  global.fetch = jest.fn().mockResolvedValue(new Response(JSON.stringify({ data: orders })));
  const access = await checkCourseAccess(9, course.id, course.slug);
  expect(access.hasAccess).toBe(false);
  expect(access.purchasedChapterIds).toEqual(getPurchasedChapterIds(orders, course));
  expect(access.purchasedChapterIds).not.toContain('1824');
});

test('خرید کل دوره همچنان دسترسی کامل می‌دهد', async () => {
  global.fetch = jest.fn().mockResolvedValue(new Response(JSON.stringify({ data: [paid([{ courseId: 189, slug: course.slug }])] })));
  expect((await checkCourseAccess(9, course.id, course.slug)).hasAccess).toBe(true);
});


describe('isChapterPurchasedByUser', () => {
  const chapter = { id: 78, integrationId: 'chapter-uuid-78' };
  const courseWithDoc = { id: 118, documentId: 'course-doc-118', slug: 'khakbeaflak' };

  test('شناسهٔ یکتای فصل در سشن (خرید بای‌مانی) دسترسی می‌دهد', () => {
    const session = {
      user: { enrolledChapters: [], enrolledChapterIntegrationIds: ['chapter-uuid-78'] }
    };
    expect(isChapterPurchasedByUser(chapter, { session })).toBe(true);
  });

  test('قلم سفارش بای‌مانی با documentId والد و integrationId فصل شناسایی می‌شود', () => {
    const orders = [paid([{
      type: 'chapter',
      integrationId: 'chapter-uuid-78',
      externalCourseId: 'chapter-uuid-78',
      parentExternalId: 'course-doc-118',
      price: 100
    }])];

    expect(getPurchasedChapterIds(orders, courseWithDoc)).toEqual(['chapter-uuid-78']);
    expect(isChapterPurchasedByUser(chapter, { orders, course: courseWithDoc })).toBe(true);
  });

  test('فصل دورهٔ دیگر با همان شماره دسترسی نمی‌دهد', () => {
    const orders = [paid([{
      type: 'chapter',
      chapterId: 78,
      parentExternalId: 'other-course-doc'
    }])];

    expect(getPurchasedChapterIds(orders, courseWithDoc)).toEqual([]);
    expect(isChapterPurchasedByUser(chapter, { orders, course: courseWithDoc })).toBe(false);
  });
});

describe('isCoursePurchasedByUser', () => {
  test('بررسی تابع بودن و کارکرد فلگ‌های مستقیم', () => {
    expect(typeof isCoursePurchasedByUser).toBe('function');
    expect(isCoursePurchasedByUser({ isPurchased: true })).toBe(true);
    expect(isCoursePurchasedByUser({ hasAccess: true })).toBe(true);
    expect(isCoursePurchasedByUser({ isPurchased: false })).toBe(false);
  });

  test('تشخیص از روی سشن کاربر', () => {
    const session = { user: { courses: [{ id: 189 }] } };
    expect(isCoursePurchasedByUser(course, { session })).toBe(true);
  });

  test('تشخیص از روی سفارش‌های پرداخت‌شده', () => {
    const orders = [paid([{ courseId: 189, slug: course.slug }])];
    expect(isCoursePurchasedByUser(course, { orders })).toBe(true);
  });
});

describe('isCartItemPurchasedByUser', () => {
  test('بررسی تابع بودن و کالای فیزیکی', () => {
    expect(typeof isCartItemPurchasedByUser).toBe('function');
    expect(isCartItemPurchasedByUser({ type: 'product' })).toBe(false);
  });

  test('تشخیص دوره یا فصل خریداری‌شده در سبد خرید', () => {
    const session = { user: { courses: [{ id: 189 }] } };
    expect(isCartItemPurchasedByUser({ type: 'course', id: 189 }, { session })).toBe(true);
  });
});

test('تطابق UUID فصل شناسهٔ عددی بازتولیدشده را به فصل فعلی نگاشت می‌کند', () => {
  const targetUuid = '550e8400-e29b-41d4-a716-446655440000';
  const regeneratedCourse = {
    id: 999,
    slug: 'khak-be-aflak',
    title: 'خاک به افلاک',
    chapters: [
      { id: 140, integrationId: targetUuid, title: 'فصل ۱' },
      { id: 141, integrationId: 'other-uuid', title: 'فصل ۲' },
    ],
  };
  const oldOrderItem = {
    __component: 'order.course-order-item',
    type: 'chapter',
    courseId: 100,
    chapterId: 78,
    chapterIntegrationId: targetUuid,
    slug: 'khak-be-aflak-chapter-78',
    title: 'خاک به افلاک - فصل ۱',
  };

  const result = getPurchasedChapterIds([paid([oldOrderItem])], regeneratedCourse);
  expect(result).toEqual(expect.arrayContaining(['140', targetUuid]));
  expect(result).not.toContain('78');
});

test('UUID فصل متعلق به دوره دیگر مجوز دسترسی به دوره جاری نمی‌دهد', () => {
  const anotherCourse = {
    id: 500,
    slug: 'another-course',
    title: 'دوره دیگر',
    chapters: [{ id: 10, integrationId: 'uuid-1', title: 'فصل ۱' }],
  };
  const orderItemForDifferentCourse = {
    __component: 'order.course-order-item',
    type: 'chapter',
    courseId: 999,
    chapterIntegrationId: 'uuid-1',
    slug: 'different-course-chapter-1',
    title: 'دوره کاملاً متفاوت - فصل ۱',
  };

  expect(getPurchasedChapterIds([paid([orderItemForDifferentCourse])], anotherCourse)).toEqual([]);
});

describe('طبقه‌بندی تنوع کالای فیزیکی با parentExternalId (بر اساس نوع صریح)', () => {
  test('قلم Product یا product دارای parentExternalId به عنوان فصل شناسایی نمی‌شود', () => {
    expect(isChapterOrderItem({
      itemType: 'Product',
      externalItemId: 'variant-1',
      parentExternalId: 'product-doc-1',
      title: 'کتاب طرح الهی - جلد سخت',
    })).toBe(false);

    expect(isChapterOrderItem({
      itemType: 'product',
      externalItemId: 'variant-2',
      parentExternalId: 'product-doc-1',
      title: 'کتاب فصل ۱',
    })).toBe(false);

    expect(isChapterOrderItem({
      externalItemId: 'item-3',
      parentExternalId: 'some-doc-1',
      title: 'آیتم بدون نوع فصل',
    })).toBe(false);
  });

  test('فقط قلم با نوع صریح CourseChapter یا course_chapter به عنوان فصل شناسایی می‌شود', () => {
    expect(isChapterOrderItem({
      itemType: 'CourseChapter',
      externalItemId: 'ch-1',
      parentExternalId: 'course-doc-1',
      title: 'مقدمه',
    })).toBe(true);

    expect(isChapterOrderItem({
      type: 'course_chapter',
      externalItemId: 'ch-2',
      parentExternalId: 'course-doc-1',
      title: 'مقدمه',
    })).toBe(true);
  });

  test('کالای فیزیکی با parentExternalId برابر با documentId دوره، مالکیت دوره یا فصل نمی‌سازد', () => {
    const courseDoc = { id: 118, documentId: 'shared-doc-id', slug: 'khakbeaflak' };
    const orders = [paid([{
      itemType: 'Product',
      type: 'product',
      externalItemId: 'variant-uuid-1',
      parentExternalId: 'shared-doc-id',
      title: 'کتاب - جلد سخت',
    }])];

    expect(isCoursePurchasedByUser(courseDoc, { orders, checkChapters: true })).toBe(false);
    expect(isCartItemPurchasedByUser({
      type: 'product',
      itemType: 'Product',
      variantId: 'variant-uuid-1',
      parentExternalId: 'shared-doc-id',
    }, { orders })).toBe(false);
  });
});
