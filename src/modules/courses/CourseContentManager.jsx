'use client';

import React, { useState, useRef, useEffect, useMemo } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import clsx from 'clsx';
import useAuthStore from '@/store/authStore';
import { useAccountOrderItems } from '@/hooks/useAccountOrders';
import { useCartStore } from '@/store/useCartStore';
import { isOrderPaid } from '@/lib/constants/orderConstants';
import { getPurchasedChapterIds, isChapterPurchasedByUser } from '@/lib/courseAccessUtils';
import Modal from '@/components/ui/Modal/Modal';
import VideoJSPlayer from './VideoJSPlayer';
import PlyrAudioPlayer from './PlyrAudioPlayer';
import AddToCartButton from '@/components/ui/AddToCartButton/AddToCartButton';
import PriceWithHint from '@/components/ui/PriceWithHint/PriceWithHint';
import NoorRateBadge from '@/components/ui/NoorRateBadge/NoorRateBadge';
import { formatChapterDisplayTitle, rememberChapterCourse } from '@/lib/courseTitleUtils';
import moduleStyles from './CourseContentManager.module.scss';

/**
 * مدیر معماری سرفصل‌های دوگانه دوره (Dual-Mode Course Content Manager)
 * 
 * این کامپوننت سرفصل‌های دوره را در دو حالت مدیریت می‌کند:
 * 1. حالت غیرفصلی (Non-Chaptered / Flat List): خرید یکجای دوره
 * 2. حالت فصلی (Chaptered / Accordion): امکان خرید مجزای هر فصل یا خرید کامل دوره
 * 
 * همراه با کنترل دسترسی سطحی (Access Control Logic) برای دوره و فصل‌ها.
 */
export default function CourseContentManager({ course, styles: propStyles }) {
  // ادغام استایل‌های کلس SCSS module محلی با استایل‌های احتمالی پاس داده شده از صفحه
  const styles = { ...moduleStyles, ...propStyles };

  // =========================================================================
  // گام ۱: مدیریت احراز هویت و استیت‌ها (State & Auth Setup)
  // =========================================================================

  // استخراج داده‌های سشن کاربر از NextAuth
  const { data: session, status } = useSession();
  const isAuthenticated = status === 'authenticated';

  // استخراج دوره‌ها و فصل‌های خریداری‌شده کاربر از داخل سشن
  const enrolledCourses = session?.user?.enrolledCourses || [];
  const enrolledSlugs = session?.user?.enrolledSlugs || [];

  const router = useRouter();
  const openAuthModal = useAuthStore((state) => state.openAuthModal);

  // دریافت سفارشات از Zustand
  const orders = useAccountOrderItems();

  // اکشن افزوده به سبد خرید و لیست آیتم‌ها از Zustand useCartStore
  const addItem = useCartStore((state) => state.addItem);
  const removeItem = useCartStore((state) => state.removeItemManually || state.removeItem);
  const cartItems = useCartStore((state) => state.items);

  const matchesChapterCartItem = (item, chapterOrId) => {
    if (item.type !== 'chapter') return false;
    const chId = typeof chapterOrId === 'object' ? chapterOrId?.id : chapterOrId;
    const integrationId = typeof chapterOrId === 'object' ? chapterOrId?.integrationId : null;
    if (integrationId && (item.integrationId === integrationId || item.externalCourseId === integrationId)) {
      return true;
    }
    return item.id === `chapter-${chId}` || item.id === `chapter-${integrationId}` || String(item.chapterId) === String(chId);
  };

  const isChapterInCart = (chapterOrId) =>
    cartItems.some((item) => matchesChapterCartItem(item, chapterOrId));

  // بررسی اینکه آیا پکیج کامل این دوره در سبد خرید موجود است
  const isParentCourseInCart = useMemo(() => {
    return cartItems.some((ci) => {
      if (ci.type !== 'course') return false;
      const matchesId = course.id && String(ci.id) === String(course.id);
      const matchesDoc = course.documentId && String(ci.documentId || ci.id) === String(course.documentId);
      const matchesSlug = course.slug && ci.slug === course.slug;
      return matchesId || matchesDoc || matchesSlug;
    });
  }, [cartItems, course]);

  const handleRemoveChapterFromCart = (chapter, event) => {
    event?.stopPropagation();
    const matched = cartItems.find((item) => matchesChapterCartItem(item, chapter));
    removeItem(matched ? matched.id : `chapter-${chapter.integrationId || chapter.id}`, 'chapter');
  };

  // استیت‌های محلی برای پخش‌کننده ویدیو/صوت و آکوردئون
  const [activeLesson, setActiveLesson] = useState(null);
  const [playMode, setPlayMode] = useState('audio'); // 'audio' یا 'video'
  const [openChapterId, setOpenChapterId] = useState(null); // مدیریت باز بودن آکوردئون فصل‌ها
  const [addedChapterModal, setAddedChapterModal] = useState(null); // مودال تایید اضافه شدن فصل به سبد
  const [parentCourseNoticeModal, setParentCourseNoticeModal] = useState(false); // مودال اخطار وجود دوره کامل در سبد
  const [wasUnauthenticated, setWasUnauthenticated] = useState(false);
  const [lastListenedLessonId, setLastListenedLessonId] = useState(null); // ذخیره و نمایش آخرین جلسه گوش‌داده شده
  const listRef = useRef(null);
  const playerSectionRef = useRef(null);
  const mediaToggleRef = useRef(null);

  // بازیابی آخرین جلسه گوش‌داده شده کاربر از LocalStorage در هنگام بارگذاری دوره
  useEffect(() => {
    try {
      const cId = course?.id ? String(course.id) : null;
      const docId = course?.documentId ? String(course.documentId) : null;
      const slug = course?.slug ? String(course.slug) : null;

      const savedLessonId =
        (cId && localStorage.getItem(`last_listened_lesson_c${cId}`)) ||
        (docId && localStorage.getItem(`last_listened_lesson_c${docId}`)) ||
        (slug && localStorage.getItem(`last_listened_lesson_slug_${slug}`)) ||
        null;

      if (savedLessonId) {
        const cleanId = String(savedLessonId).replace('-video', '').replace('-audio', '');
        setLastListenedLessonId(cleanId);

        // اگر دوره دارای فصل است، فصل مربوط به این جلسه را به طور خودکار باز می‌کنیم تا کاربر بلافاصله آن را ببیند
        if (course?.isChaptered && Array.isArray(course?.chapters)) {
          const parentChapter = course.chapters.find((ch) => {
            const lessons = ch.lessons || ch.curriculum || [];
            return lessons.some(
              (l) => String(l.id).replace('-video', '').replace('-audio', '') === cleanId
            );
          });
          if (parentChapter) {
            setOpenChapterId(parentChapter.id);
          }
        }
      }
    } catch (e) {
      console.warn('Error reading last listened lesson from localStorage:', e);
    }
  }, [course]);

  // ذخیره آخرین جلسه گوش داده شده در LocalStorage
  const saveLastListenedLesson = (lesson) => {
    if (!lesson || !lesson.id) return;
    const cleanId = String(lesson.id).replace('-video', '').replace('-audio', '');
    setLastListenedLessonId(cleanId);

    try {
      const cId = course?.id ? String(course.id) : null;
      const docId = course?.documentId ? String(course.documentId) : null;
      const slug = course?.slug ? String(course.slug) : null;

      if (cId) localStorage.setItem(`last_listened_lesson_c${cId}`, cleanId);
      if (docId) localStorage.setItem(`last_listened_lesson_c${docId}`, cleanId);
      if (slug) localStorage.setItem(`last_listened_lesson_slug_${slug}`, cleanId);

      // ذخیره در تاریخچه سراسری آخرین دوره‌های گوش داده شده
      const recent = JSON.parse(localStorage.getItem('recent_listened_courses') || '{}');
      const courseKey = slug || docId || cId;
      if (courseKey) {
        recent[courseKey] = {
          lessonId: cleanId,
          lessonTitle: lesson.title,
          courseTitle: course?.title,
          courseSlug: slug,
          updatedAt: Date.now(),
        };
        localStorage.setItem('recent_listened_courses', JSON.stringify(recent));
      }
    } catch (e) {
      console.warn('Error saving last listened lesson to localStorage:', e);
    }
  };

  // بررسی رایگان بودن کل دوره
  const isFreeCourse = course.priceNoor === 0 || (typeof course.price === 'object' ? (course.price?.noor === 0 || course.price?.toman === 0) : course.price === 0);

  // بررسی خرید از طریق سفارشات با useMemo جهت داشتن مرجع پایدار (جلوگیری از حلقه بی‌نهایت رندر)
  // ⚠️ فقط سفارش‌های پرداخت‌شده و تأییدشده دسترسی ایجاد می‌کنند (سفارش‌های کارت‌به‌کارت pending تا زمان تأیید ادمین دسترسی نمی‌دهند)
  const isPurchasedInOrders = useMemo(() => {
    return orders.some((order) => {
      if (!isOrderPaid(order)) return false;

      const items = order.attributes?.items || order.items || [];
      return items.some((item) => {
        const rawType = String(item?.itemType || item?.type || '').trim().toLowerCase().replace(/_/g, '');
        if (rawType === 'product' || item?.__component === 'order.product-order-item') return false;
        // اگر آیتم مربوط به فصل باشد، نباید دسترسی کل دوره ایجاد کند
        const isChapterItem = Boolean(
          rawType === 'chapter' ||
          rawType === 'coursechapter' ||
          item.chapterId ||
          (item.slug && String(item.slug).includes('-chapter-')) ||
          (item.id && String(item.id).startsWith('chapter-'))
        );
        if (isChapterItem) return false;

        return (
          item.slug === course.slug ||
          String(item.courseId) === String(course.id) ||
          String(item.id) === String(course.id) ||
          String(item.documentId) === String(course.documentId)
        );
      });
    });
  }, [orders, course]);

  const purchasedChapterIdsFromOrders = useMemo(() => {
    return getPurchasedChapterIds(orders, course);
  }, [orders, course]);

  const hasPurchasedAllChaptersInOrders = useMemo(() => {
    if (!course?.isChaptered || !Array.isArray(course?.chapters) || course.chapters.length === 0) return false;
    return course.chapters.every((ch) => {
      const ids = [ch?.id, ch?.integrationId].filter((id) => id != null).map(String);
      return ids.some((id) => purchasedChapterIdsFromOrders.includes(id));
    });
  }, [course, purchasedChapterIdsFromOrders]);

  // بررسی مالکیت کلی دوره (از طریق سفارشات، سشن یا رایگان بودن)
  const isEnrolledInSession = Boolean(
    session?.user?.courses?.some((c) =>
      String(c.id) === String(course.id) ||
      (course.documentId && String(c.documentId) === String(course.documentId)) ||
      c.slug === course.slug
    ) ||
    enrolledCourses.some((id) => String(id) === String(course.id) || (course.documentId && String(id) === String(course.documentId))) ||
    (course.documentId && Array.isArray(session?.user?.enrolledCourseDocumentIds) && session.user.enrolledCourseDocumentIds.some((d) => String(d) === String(course.documentId))) ||
    enrolledSlugs.some((s) => s === course.slug)
  );

  const hasFullCourseAccess = isFreeCourse || course.isPurchased === true || isPurchasedInOrders || isEnrolledInSession || hasPurchasedAllChaptersInOrders;

  // هماهنگی بروزرسانی داده‌ها هنگام لاگین کاربر
  useEffect(() => {
    if (status === 'unauthenticated') {
      setWasUnauthenticated(true);
    }
    if (status === 'authenticated') {
      if (wasUnauthenticated) {
        router.refresh();
        setWasUnauthenticated(false);
      }
    }
  }, [status, wasUnauthenticated, router]); // eslint-disable-line react-hooks/exhaustive-deps

  // =========================================================================
  // منطق کنترل دسترسی فصل‌ها (Chapter Access Logic)
  // =========================================================================

  /**
   * بررسی دسترسی کاربر به یک فصل مشخص
   * کاربر به فصل دسترسی دارد اگر:
   * 1. کل دوره را خریده باشد (hasFullCourseAccess)
   * 2. فصل رایگان باشد
   * 3. فصل در سفارشات پرداخت‌شده کاربر (orders) یا سشن (شناسه عددی یا UUID) ثبت شده باشد
   */
  const checkChapterAccess = (chapter) => {
    if (hasFullCourseAccess) return true;
    // فلگ سرور بر دادهٔ قدیمی سشن/سفارش مقدم است تا وضعیت بلافاصله پس از خرید یکسان بماند.
    if (chapter?.isPurchased === true || chapter?.hasAccess === true) return true;

    const chapterPrice = chapter.priceNoor ?? (typeof chapter.price === 'object' ? (chapter.price?.noor ?? chapter.price?.toman) : chapter.price) ?? 0;
    if (chapterPrice === 0 || chapter.isFree) return true;

    return isChapterPurchasedByUser(chapter, { session, orders, course, purchasedChapterIds: purchasedChapterIdsFromOrders });
  };

  /**
   * هندلر افزودن یک فصل مشخص به سبد خرید
   * هویت پایدار فصل integrationId و هویت والد documentId است.
   * اگر داده لازم از سرور نرسیده باشد، کمبود قرارداد گزارش می‌شود و حدس زده نمی‌شود.
   */
  const handleAddChapterToCart = (chapter, event) => {
    event?.stopPropagation();

    if (!chapter?.integrationId || !course?.documentId) {
      alert('کمبود قرارداد سرور: شناسهٔ یکتای فصل (integrationId) یا والد (documentId) دریافت نشد. لطفاً صفحه را تازه‌سازی کرده یا با پشتیبانی تماس بگیرید.');
      return;
    }

    const chapterPrice = chapter.priceNoor ?? (typeof chapter.price === 'object' ? (chapter.price?.noor ?? chapter.price?.toman) : chapter.price) ?? 0;

    rememberChapterCourse(chapter.integrationId, course.title, chapter.title, course.documentId);

    addItem({
      id: `chapter-${chapter.integrationId}`,
      chapterId: chapter.id,
      integrationId: chapter.integrationId,
      externalCourseId: chapter.integrationId,
      parentExternalId: course.documentId,
      courseDocumentId: course.documentId,
      courseId: course.id || course.documentId,
      slug: `${course.slug}-chapter-${chapter.id}`,
      title: formatChapterDisplayTitle(course.title, chapter.title),
      chapterTitle: chapter.title,
      courseTitle: course.title,
      price: chapterPrice,
      priceNoor: chapterPrice,
      image: course.media?.url || '/images/forempties2.png',
      type: 'chapter',
    });

    setAddedChapterModal(chapter);
  };

  /**
   * هندلر انتخاب جلسه برای پخش در پلیر
   */
  const handleLessonClick = (lesson, isUnlocked, event) => {
    if (!isUnlocked) {
      if (!isAuthenticated) {
        openAuthModal();
      } else {
        alert('این جلسه قفل است. برای دسترسی، دوره یا فصل مربوطه را تهیه کنید.');
      }
      return;
    }

    // ذخیره آخرین جلسه انتخاب‌شده در LocalStorage
    saveLastListenedLesson(lesson);

    const hasVideo = Boolean(lesson.videoUrl);
    const hasAudio = Boolean(lesson.audioUrl);

    // اولویت انتخاب نوع مدیا:
    // ۱. اگر جلسه فقط فایل صوتی دارد -> audio
    // ۲. اگر جلسه هر دو را دارد -> حفظ مد فعلی اگر معتبر باشد، در غیر این صورت پیش‌فرض video
    // ۳. در غیر این صورت -> video
    let nextMode = 'video';
    if (!hasVideo && hasAudio) {
      nextMode = 'audio';
    } else if (hasVideo && hasAudio) {
      nextMode = playMode === 'audio' ? 'audio' : 'video';
    } else {
      nextMode = 'video';
    }

    setActiveLesson(lesson);
    setPlayMode(nextMode);

    // رفتار اسکرول: پس از انتخاب جلسه، اسکرول نرم به ابتدای tabsWrapper انجام می‌شود
    // scrollToElement ارتفاع navbar ثابت را هم لحاظ می‌کند تا پلیر پشت navbar پنهان نشود
    setTimeout(() => {
      const tabsWrapper = document.getElementById('course-tabs-wrapper');
      scrollToElement(tabsWrapper || mediaToggleRef.current || playerSectionRef.current);
    }, 100);
  };

  /**
   * اسکرول نرم به یک المان با در نظر گرفتن ارتفاع navbar ثابت (fixed)
   * از window.scrollTo استفاده می‌کند تا المان پشت navbar پنهان نشود
   */
  const scrollToElement = (element, extraOffset = 0) => {
    if (!element) return;
    const NAVBAR_HEIGHT = 100; // ارتفاع navbar ثابت + کمی فضای تنفس
    const rect = element.getBoundingClientRect();
    const absoluteTop = rect.top + window.scrollY;
    window.scrollTo({
      top: absoluteTop - NAVBAR_HEIGHT - extraOffset,
      behavior: 'smooth',
    });
  };

  /**
   * اسکرول نرم به آیتم انتخاب شده
   */
  const scrollToItem = (event) => {
    if (event && listRef.current) {
      const listItem = event.currentTarget;
      const listContainer = listRef.current;
      const containerTop = listContainer.getBoundingClientRect().top;
      const itemTop = listItem.getBoundingClientRect().top;
      const currentScroll = listContainer.scrollTop;
      const targetScroll = currentScroll + (itemTop - containerTop) - 10;

      setTimeout(() => {
        listContainer.scrollTo({
          top: targetScroll,
          behavior: 'smooth',
        });
      }, 50);
    }
  };

  /**
   * هندلر باز و بسته کردن آکوردئون فصل‌ها
   * در صورت قفل بودن فصل، کلیک روی سربرگ فصل نیز افزودن فصل به سبد خرید را هدایت می‌کند
   */
  const handleToggleChapter = (chapter, event) => {
    const isUnlocked = checkChapterAccess(chapter);
    if (isUnlocked) {
      setOpenChapterId((prev) => (prev === chapter.id ? null : chapter.id));
    } else {
      handleAddChapterToCart(chapter, event);
    }
  };

  // --- محاسبات پلیر ---
  const hasBoth = activeLesson?.videoUrl && activeLesson?.audioUrl;

  // بررسی اینکه آیا دوره به طور کلی هر دو نوع مدیا (صوت و ویدیو) دارد
  // برای نمایش mediaToggle قبل از انتخاب جلسه
  const courseHasBoth = useMemo(() => {
    const allLessons = course.isChaptered
      ? (course.chapters || []).flatMap((ch) => ch.lessons || ch.curriculum || [])
      : (course.curriculum || []);
    return allLessons.some((l) => l.videoUrl && l.audioUrl);
  }, [course]);

  const activeUrl =
    playMode === 'audio'
      ? activeLesson?.audioUrl
      : activeLesson?.videoUrl || activeLesson?.audioUrl;
  const isAparat = activeUrl?.includes('aparat.com/v/');
  const isAudio = !isAparat && playMode === 'audio' && !!activeLesson?.audioUrl;

  const getAparatEmbedUrl = (url) => {
    if (!url) return '';
    const videoId = url.split('/v/')[1]?.split('?')[0];
    return `https://www.aparat.com/video/video/embed/videohash/${videoId}/vt/frame`;
  };

  const videoJsOptions = useMemo(() => {
    if (!activeLesson || isAparat || isAudio) return null;
    return {
      autoplay: true,
      controls: true,
      responsive: true,
      fluid: false,
      fill: true,
      aspectRatio: '16:9',
      poster: course.media?.url,
      controlBar: {
        skipButtons: {
          forward: 10,
          backward: 10,
        },
      },
      sources: [
        {
          src: activeUrl,
          type: activeUrl?.includes('.m3u8') ? 'application/x-mpegURL' : 'video/mp4',
        },
      ],
    };
  }, [activeLesson, isAparat, isAudio, activeUrl, course.media?.url]);

  // تشخیص نوع دوره (فصلی یا غیرفصلی)
  const isChaptered = Boolean(
    course.isChaptered && course.chapters && course.chapters.length > 0
  );

  return (
    <div className={styles.contentManager}>
      {/* =========================================================================
          بخش ویدیو / صوت پلیر (Media Player Section) با تدابیر ضد دانلود
          ========================================================================= */}
      <div
        ref={playerSectionRef}
        className={styles.playerSection}
        onContextMenu={(e) => e.preventDefault()}
      >
        {/* تاگل انتخاب بین ویدیو و صوت – همیشه نمایش داده می‌شود اگر دوره هر دو نوع مدیا داشته باشد */}
        {courseHasBoth && (
          <div ref={mediaToggleRef} className={styles.mediaToggle}>
            <button
              className={clsx(styles.toggleBtn, {
                [styles.toggleActive]: playMode === 'video',
              })}
              onClick={() => {
                setPlayMode('video');
                if (activeLesson) {
                  setTimeout(() => scrollToElement(mediaToggleRef.current), 50);
                }
              }}
            >
              🎥 ویدیو
            </button>
            <button
              className={clsx(styles.toggleBtn, {
                [styles.toggleActive]: playMode === 'audio',
              })}
              onClick={() => {
                setPlayMode('audio');
                if (activeLesson) {
                  setTimeout(() => scrollToElement(mediaToggleRef.current), 50);
                }
              }}
            >
              🎵 صوت
            </button>
          </div>
        )}

        {activeLesson && (
          <div className={styles.playerWrapper} onContextMenu={(e) => e.preventDefault()}>
            {/* رندر پلیر مربوطه: آپارات / Plyr صوتی / Video.js ویدیویی */}
            {isAparat ? (
              <div className={styles.aparatWrapper}>
                <iframe
                  key={`${activeLesson.id}-${playMode}`}
                  src={getAparatEmbedUrl(activeUrl)}
                  allowFullScreen={true}
                ></iframe>
              </div>
            ) : isAudio ? (
              <div className={styles.audioWrapper}>
                <button
                  className={styles.audioCloseBtn}
                  onClick={() => setActiveLesson(null)}
                  aria-label="بستن پخش‌کننده صوتی"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
                </button>
                <PlyrAudioPlayer
                  key={`${activeLesson.id}-audio`}
                  src={activeUrl}
                  courseId={course.documentId || course.id}
                  lessonId={activeLesson.id}
                  user={session?.user}
                  autoplay={true}
                />
              </div>
            ) : (
              <div className={styles.videoContainer}>
                <VideoJSPlayer
                  key={`${activeLesson.id}-video`}
                  options={videoJsOptions}
                  courseId={course.documentId || course.id}
                  lessonId={`${activeLesson.id}-video`}
                  isAudio={false}
                  user={session?.user}
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* =========================================================================
          گام ۲ & ۳: انشعاب رندرینگ سرفصل‌ها (Render Branching: Branch A & Branch B)
          ========================================================================= */}
      <div className={styles.curriculumSection}>

        {isChaptered ? (
          <>
            {course.chapters.some((chapter) => {
              const chapterPrice = chapter.priceNoor ?? (typeof chapter.price === 'object' ? (chapter.price?.noor ?? chapter.price?.toman) : chapter.price) ?? 0;
              return !checkChapterAccess(chapter) && chapterPrice > 0;
            }) && (
              <div className={styles.chaptersRateBar}>
                <NoorRateBadge align="start" />
              </div>
            )}
            <div className={styles.accordion}>
            {course.chapters.map((chapter, index) => {
              const isUnlocked = checkChapterAccess(chapter);
              const isOpen = openChapterId === chapter.id;
              const chapterLessons = chapter.lessons || chapter.curriculum || [];
              const chapterPrice = chapter.priceNoor ?? (typeof chapter.price === 'object' ? (chapter.price?.noor ?? chapter.price?.toman) : chapter.price) ?? 0;

              return (
                <div
                  key={chapter.id || index}
                  className={clsx(styles.chapterItem, {
                    [styles.openChapter]: isOpen,
                  })}
                >
                  {/* سربرگ آکوردئون فصل (Chapter Header) */}
                  <div
                    className={styles.chapterHeader}
                    onClick={() => {
                      setOpenChapterId((prev) => (prev === chapter.id ? null : chapter.id));
                    }}
                  >
                    <div className={styles.chapterHeaderRight}>
                      <h3 className={styles.chapterTitle}>{chapter.title}</h3>
                    </div>

                    <div className={styles.chapterHeaderLeft}>
                      <div className={styles.chapterMeta}>
                        <span>{chapterLessons.length} جلسه</span>
                      </div>

                      {/* نمایش قیمت و دکمه خرید فصل مستقیماً روی هدر فصل */}
                      {!isUnlocked && chapterPrice > 0 ? (
                        <div className={styles.chapterBuyAction}>
                          <PriceWithHint price={chapterPrice} size="sm" hideHint={true} />
                          {isParentCourseInCart ? (
                            <button
                              type="button"
                              className={clsx(styles.headerBuyChapterBtn, styles.parentInCartBtn)}
                              onClick={(e) => {
                                e.stopPropagation();
                                setParentCourseNoticeModal(true);
                              }}
                              title="دوره کامل در سبد خرید شماست"
                            >
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                <circle cx="12" cy="12" r="10"></circle>
                                <line x1="12" y1="8" x2="12" y2="12"></line>
                                <line x1="12" y1="16" x2="12.01" y2="16"></line>
                              </svg>
                              <span>دوره کامل در سبد است</span>
                            </button>
                          ) : isChapterInCart(chapter.id) ? (
                            <div className={styles.chapterCartGroup}>
                              <div
                                className={clsx(styles.headerBuyChapterBtn, styles.inCartBtn)}
                              >
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                  <polyline points="20 6 9 17 4 12"></polyline>
                                </svg>
                                <span>در سبد خرید</span>
                              </div>
                              <button
                                type="button"
                                className={styles.chapterRemoveBtn}
                                onClick={(e) => handleRemoveChapterFromCart(chapter, e)}
                                title="حذف فصل از سبد خرید"
                                aria-label="حذف این فصل از سبد خرید"
                              >
                                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                  <polyline points="3 6 5 6 21 6"></polyline>
                                  <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2 2v2"></path>
                                </svg>
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              className={styles.headerBuyChapterBtn}
                              onClick={(e) => handleAddChapterToCart(chapter, e)}
                            >
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                <circle cx="9" cy="21" r="1"></circle>
                                <circle cx="20" cy="21" r="1"></circle>
                                <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"></path>
                              </svg>
                              <span>خرید فصل</span>
                            </button>
                          )}
                        </div>
                      ) : isUnlocked ? (
                        <span className={styles.unlockedBadge}>
                          ✓ دسترسی فعال
                        </span>
                      ) : (
                        <span className={styles.freeBadge}>
                          رایگان
                        </span>
                      )}

                      <div className={styles.chapterStatus}>
                        <svg
                          className={clsx(styles.chevronIcon, {
                            [styles.rotated]: isOpen,
                          })}
                          width="18" height="18"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                        >
                          <polyline points="6 9 12 15 18 9"></polyline>
                        </svg>
                      </div>
                    </div>
                  </div>

                  {/* محتوای باز شده فصل (Chapter Content & Lessons) */}
                  {isOpen && (
                    <div className={styles.chapterContent}>
                      <ul
                        className={clsx(styles.chapterLessonList, {
                          [styles.disabledList]: !isUnlocked,
                        })}
                        ref={listRef}
                      >
                        {chapterLessons.map((lesson) => {
                          const isLessonActive = activeLesson?.id === lesson.id;
                          const isLessonLocked = !isUnlocked && !lesson.isFree;
                          const cleanLessonId = String(lesson.id).replace('-video', '').replace('-audio', '');
                          const isLastListened = Boolean(lastListenedLessonId && lastListenedLessonId === cleanLessonId);

                          return (
                            <li
                              key={lesson.id}
                              className={clsx(styles.lessonItem, {
                                [styles.active]: isLessonActive,
                                [styles.lockedLesson]: isLessonLocked,
                                [styles.locked]: isLessonLocked,
                                [styles.lastListened]: isLastListened,
                              })}
                              onClick={(e) => handleLessonClick(lesson, !isLessonLocked, e)}
                            >
                              <div className={styles.lessonInfo}>
                                <span className={styles.lessonIcon}>
                                  {isLessonLocked ? (
                                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
                                  ) : isLessonActive ? (
                                    playMode === 'audio' ? (
                                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"></path></svg>
                                    ) : (
                                      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>
                                    )
                                  ) : isLastListened ? (
                                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={styles.lastListenedIcon}><path d="M3 18v-6a9 9 0 0 1 18 0v6"></path><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"></path></svg>
                                  ) : (
                                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><polygon points="10 8 16 12 10 16 10 8"></polygon></svg>
                                  )}
                                </span>
                                <span className={styles.lessonTitle}>
                                  {lesson.title}
                                </span>
                                {lesson.isFree && (
                                  <span className={styles.freeBadge}>رایگان</span>
                                )}
                              </div>
                              <div className={styles.lessonMeta}>
                                {lesson.duration && (
                                  <span className={styles.lessonDuration}>
                                    {lesson.duration}
                                  </span>
                                )}
                                <div className={styles.lessonBadges}>
                                  {isLastListened && !isLessonActive && (
                                    <span className={styles.lastListenedBadge}>
                                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                        <circle cx="12" cy="12" r="10"></circle>
                                        <polyline points="12 6 12 12 16 14"></polyline>
                                      </svg>
                                      <span>آخرین جلسه گوش‌داده‌شده</span>
                                    </span>
                                  )}
                                  {isLessonActive && (
                                    <span className={styles.playingBadge}>
                                      {playMode === 'audio' ? '🎵 در حال پخش' : '🎥 در حال پخش'}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          </>
        ) : (
          course.curriculum && (
            <ul className={styles.lessonList} ref={listRef}>
              {course.curriculum.map((lesson) => {
                const isLessonLocked = !hasFullCourseAccess && !lesson.isFree;
                const isLessonActive = activeLesson?.id === lesson.id;
                const cleanLessonId = String(lesson.id).replace('-video', '').replace('-audio', '');
                const isLastListened = Boolean(lastListenedLessonId && lastListenedLessonId === cleanLessonId);

                return (
                  <li
                    key={lesson.id}
                    className={clsx(styles.lessonItem, {
                      [styles.active]: isLessonActive,
                      [styles.lockedLesson]: isLessonLocked,
                      [styles.locked]: isLessonLocked,
                      [styles.lastListened]: isLastListened,
                    })}
                    onClick={(e) => handleLessonClick(lesson, !isLessonLocked, e)}
                  >
                    <div className={styles.lessonInfo}>
                      <span className={styles.lessonIcon}>
                        {isLessonLocked ? (
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
                        ) : isLessonActive ? (
                          playMode === 'audio' ? (
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"></path></svg>
                          ) : (
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>
                          )
                        ) : isLastListened ? (
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={styles.lastListenedIcon}><path d="M3 18v-6a9 9 0 0 1 18 0v6"></path><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"></path></svg>
                        ) : (
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><polygon points="10 8 16 12 10 16 10 8"></polygon></svg>
                        )}
                      </span>
                      <span className={styles.lessonTitle}>{lesson.title}</span>
                      {lesson.isFree && (
                        <span className={styles.freeBadge}>رایگان</span>
                      )}
                    </div>
                    <div className={styles.lessonMeta}>
                      {lesson.duration && (
                        <span className={styles.lessonDuration}>
                          {lesson.duration}
                        </span>
                      )}
                      <div className={styles.lessonBadges}>
                        {isLastListened && !isLessonActive && (
                          <span className={styles.lastListenedBadge}>
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                              <circle cx="12" cy="12" r="10"></circle>
                              <polyline points="12 6 12 12 16 14"></polyline>
                            </svg>
                            <span>آخرین جلسه گوش‌داده‌شده</span>
                          </span>
                        )}
                        {isLessonActive && (
                          <span className={styles.playingBadge}>
                            {playMode === 'audio' ? '🎵 در حال پخش' : '🎥 در حال پخش'}
                          </span>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )
        )}
      </div>

      {/* =========================================================================
          مودال سراسری تایید افزودن فصل به سبد خرید (Cart Confirmation Modal)
          ========================================================================= */}
      <Modal
        isOpen={Boolean(addedChapterModal)}
        onClose={() => setAddedChapterModal(null)}
        title="افزوده شد به سبد خرید"
      >
        <div className={styles.modalBody}>
          <p>
            فصل <strong>«{addedChapterModal?.title}»</strong> با موفقیت به سبد خرید شما اضافه شد.
          </p>
          <div className={styles.modalActions}>
            <button
              className={styles.continueBtn}
              onClick={() => setAddedChapterModal(null)}
            >
              ادامه مشاهده دوره
            </button>
          </div>
        </div>
      </Modal>

      {/* =========================================================================
          مودال راهنمای وجود دوره کامل در سبد خرید (Parent Course In Cart Modal)
          ========================================================================= */}
      <Modal
        isOpen={parentCourseNoticeModal}
        onClose={() => setParentCourseNoticeModal(false)}
        title="دوره کامل در سبد خرید شماست"
      >
        <div className={styles.modalBody}>
          <p style={{ lineHeight: '1.7', fontSize: '0.95rem' }}>
            شما پکیج کامل این دوره را به سبد خرید اضافه کرده‌اید. برای خرید جداگانهٔ این فصل، ابتدا دوره کامل را از سبد خرید حذف کنید.
          </p>
          <div className={styles.modalActions}>

            <button
              type="button"
              className={styles.continueBtn}
              onClick={() => setParentCourseNoticeModal(false)}
            >
              متوجه شدم
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
