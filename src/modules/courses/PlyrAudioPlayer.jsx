'use client';

import React, { useEffect, useRef } from 'react';

/**
 * کامپوننت پلیر صوتی Plyr
 * از کتابخانه Plyr برای پخش فایل‌های صوتی با استایل پیش‌فرض و حرفه‌ای استفاده می‌کند.
 * مدیریت کامل ذخیره‌سازی پیشرفت کاربر هر ۵ ثانیه و بازیابی خودکار زمان پخش (Resume Playback).
 *
 * @param {string} props.src - آدرس فایل صوتی
 * @param {string} props.courseId - شناسه دوره (برای ذخیره پیشرفت)
 * @param {string} props.lessonId - شناسه جلسه (برای ذخیره پیشرفت)
 */
export default function PlyrAudioPlayer({
  src,
  courseId,
  lessonId,
  user,
  autoplay = false,
  storageKey: customStorageKey = null,
  className = '',
  padding = '16px',
}) {
  const audioRef = useRef(null);
  const playerRef = useRef(null);
  // نگه‌داری اشاره‌گر به handlers جهت دسترسی در cleanup خارج از async scope
  const beforeUnloadRef = useRef(null);
  const visibilityRef = useRef(null);

  useEffect(() => {
    if (!audioRef.current) return;

    let player;

    // Dynamic import برای جلوگیری از خطای SSR
    const initPlyr = async () => {
      const PlyrModule = await import('plyr');
      const Plyr = PlyrModule.default;

      // ایمپورت CSS به صورت داینامیک
      await import('plyr/dist/plyr.css');

      // کلید ذخیره‌سازی سرعت پخش
      const SPEED_STORAGE_KEY = 'plyr_audio_playback_speed';
      const AVAILABLE_SPEEDS = [1, 1.25, 1.5, 1.75, 2];
      let savedSpeed = 1;
      try {
        const stored = parseFloat(localStorage.getItem(SPEED_STORAGE_KEY));
        if (AVAILABLE_SPEEDS.includes(stored)) {
          savedSpeed = stored;
        }
      } catch (e) {}

      player = new Plyr(audioRef.current, {
        // آیکون‌های Plyr 3.8.4 از خود سایت بارگذاری می‌شوند تا به CDN و کش آن وابسته نباشند.
        iconUrl: '/vendor/plyr/3.8.4/plyr.svg',
        controls: [
          'rewind',
          'play',
          'fast-forward',
          'progress',
          'current-time',
          'duration',
          'mute',
          'volume',
        ],
        seekTime: 10,
        i18n: {
          rewind: '۱۰ ثانیه عقب',
          fastForward: '۱۰ ثانیه جلو',
          play: 'پخش',
          pause: 'توقف',
          seek: 'تغییر زمان',
          played: 'پخش شده',
          duration: 'مدت زمان',
          volume: 'صدا',
          mute: 'بی‌صدا',
          unmute: 'با صدا',
        },
      });

      const REPLAY_10_SVG = `<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M11.99 5V1l-5 5 5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6h-2c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z"/><path d="M10.89 16h-.85v-3.26l-1.01.31v-.69l1.77-.63h.09zM15.17 14.24c0 .32-.03.6-.1.82s-.17.42-.29.57-.28.26-.45.33-.37.1-.59.1-.41-.03-.59-.1-.33-.18-.46-.33-.23-.34-.3-.57-.11-.5-.11-.82v-.74c0-.32.03-.6.1-.82s.17-.42.29-.57.28-.26.45-.33.37-.1.59-.1.41.03.59.1.33.18.46.33.23.34.3.57.11.5.11.82zm-.85-.86c0-.19-.01-.35-.04-.48s-.07-.23-.12-.31-.11-.14-.19-.17-.16-.05-.25-.05-.18.02-.25.05-.14.09-.19.17-.09.18-.12.31-.04.29-.04.48v.97c0 .19.01.35.04.48s.07.24.12.32.11.14.19.17.16.05.25.05.18-.02.25-.05.14-.09.19-.17.09-.19.11-.32.04-.29.04-.48v-.97z"/></svg>`;
      const FORWARD_10_SVG = `<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M18 13c0 3.31-2.69 6-6 6s-6-2.69-6-6 2.69-6 6-6v4l5-5-5-5v4c-4.42 0-8 3.58-8 8s3.58 8 8 8 8-3.58 8-8z"/><path d="M10.86 15.94v-4.27h-.09L9 12.3v.69l1.01-.31v3.26zM12.25 13.44v.74c0 1.9 1.31 1.82 1.44 1.82.14 0 1.44.09 1.44-1.82v-.74c0-1.9-1.31-1.82-1.44-1.82-.14 0-1.44-.09-1.44 1.82m2.04-.12v.97c0 .77-.21 1.03-.59 1.03s-.6-.26-.6-1.03v-.97c0-.75.22-1.01.59-1.01.38-.01.6.26.6 1.01"/></svg>`;

      const updateSpeedBadge = (speed) => {
        const container = player.elements?.container;
        if (!container) return;
        const curSpeed = speed ?? player.speed ?? audioRef.current?.playbackRate ?? 1;
        const speedBtn = container.querySelector('[data-plyr="custom-speed"]');
        if (speedBtn) {
          const label = curSpeed === 1 ? '1×' : `${curSpeed}×`;
          speedBtn.innerHTML = `<span>${label}</span>`;
          speedBtn.setAttribute('title', `سرعت پخش: ${label} (کلیک برای تغییر)`);
        }
      };

      const updateCustomControls = () => {
        const container = player.elements?.container;
        if (!container) return;

        // مسدودسازی کلیک راست روی کانتینر Plyr
        container.addEventListener('contextmenu', (e) => e.preventDefault());

        const rewindBtn = container.querySelector('[data-plyr="rewind"]');
        if (rewindBtn) {
          rewindBtn.innerHTML = REPLAY_10_SVG + '<span class="plyr__sr-only">۱۰ ثانیه عقب</span>';
          rewindBtn.addEventListener('touchend', () => setTimeout(() => rewindBtn.blur(), 50), { passive: true });
          rewindBtn.addEventListener('mouseup', () => setTimeout(() => rewindBtn.blur(), 50), { passive: true });
        }
        const fwdBtn = container.querySelector('[data-plyr="fast-forward"]');
        if (fwdBtn) {
          fwdBtn.innerHTML = FORWARD_10_SVG + '<span class="plyr__sr-only">۱۰ ثانیه جلو</span>';
          fwdBtn.addEventListener('touchend', () => setTimeout(() => fwdBtn.blur(), 50), { passive: true });
          fwdBtn.addEventListener('mouseup', () => setTimeout(() => fwdBtn.blur(), 50), { passive: true });
        }

        // دکمه تغییر سریع سرعت پخش (۱x, ۱.۲۵x, ۱.۵x, ۱.۷۵x, ۲x)
        // const controls = container.querySelector('.plyr__controls');
        // if (controls) {
        //   let speedBtn = controls.querySelector('[data-plyr="custom-speed"]');
        //   if (!speedBtn) {
        //     speedBtn = document.createElement('button');
        //     speedBtn.type = 'button';
        //     speedBtn.className = 'plyr__control plyr__control--speed-badge';
        //     speedBtn.setAttribute('data-plyr', 'custom-speed');

        //     speedBtn.addEventListener('click', (e) => {
        //       e.stopPropagation();
        //       const cycleList = [1, 1.25, 1.5, 1.75, 2];
        //       const cur = player.speed || audioRef.current?.playbackRate || 1;
        //       const idx = cycleList.indexOf(cur);
        //       const next = idx === -1 ? 1 : cycleList[(idx + 1) % cycleList.length];
        //       player.speed = next;
        //       if (audioRef.current) {
        //         audioRef.current.playbackRate = next;
        //       }
        //       try {
        //         localStorage.setItem(SPEED_STORAGE_KEY, next.toString());
        //       } catch (err) {}
        //       updateSpeedBadge(next);
        //     });

        //     controls.appendChild(speedBtn);
        //   }
        //   updateSpeedBadge(player.speed || savedSpeed);
        // }
      };

      player.on('ready', () => {
        if (savedSpeed && savedSpeed !== 1) {
          player.speed = savedSpeed;
          if (audioRef.current) {
            audioRef.current.playbackRate = savedSpeed;
          }
        }
        updateCustomControls();
      });

      player.on('play', () => {
        const cur = player.speed || audioRef.current?.playbackRate || 1;
        const currentSaved = parseFloat(localStorage.getItem(SPEED_STORAGE_KEY)) || savedSpeed;
        if (currentSaved && cur !== currentSaved) {
          player.speed = currentSaved;
          if (audioRef.current) {
            audioRef.current.playbackRate = currentSaved;
          }
          updateSpeedBadge(currentSaved);
        }
      });

      // ذخیره‌سازی سرعت هنگام تغییر
      player.on('ratechange', () => {
        const curSpeed = player.speed || audioRef.current?.playbackRate || 1;
        try {
          localStorage.setItem(SPEED_STORAGE_KEY, curSpeed.toString());
        } catch (e) {}
        updateSpeedBadge(curSpeed);
      });

      setTimeout(updateCustomControls, 100);

      playerRef.current = player;

      // --- کلید یکتا و یکپارچه ذخیره‌سازی پیشرفت پخش ---
      const cleanLessonId = lessonId ? String(lessonId).replace('-video', '').replace('-audio', '') : null;
      const storageKey = customStorageKey || (courseId && cleanLessonId ? `media_progress_c${courseId}_l${cleanLessonId}` : null);

      // --- سیستم بازیابی پیشرفت پخش صوتی ---
      // hasRestored: true وقتی restore انجام شد (چه زمانی وجود داشت چه نه)
      let hasRestored = false;

      const doAutoplay = () => {
        if (autoplay) {
          player.play().catch(() => {
            // برخی مرورگرها autoplay را block می‌کنند - بی‌صدا بگذریم
          });
        }
      };

      const restoreProgress = () => {
        if (hasRestored) return;

        const mediaEl = audioRef.current;
        // صبر می‌کنیم تا metadata مدیا کاملاً لود شود
        if (!mediaEl || mediaEl.readyState < 1) return;

        const savedTime = storageKey ? localStorage.getItem(storageKey) : null;
        if (!savedTime || isNaN(savedTime)) {
          // هیچ پیشرفتی ذخیره نشده - مستقیم autoplay
          hasRestored = true;
          doAutoplay();
          return;
        }

        const time = parseFloat(savedTime);
        if (time > 0 && (!mediaEl.duration || time < mediaEl.duration)) {
          player.currentTime = time;
        }
        hasRestored = true;
        // autoplay را پس از set کردن currentTime شروع می‌کنیم
        doAutoplay();
      };

      // گوش دادن به رویدادهای مختلف آمادگی مدیا برای بازیابی قطعی زمان
      player.on('loadedmetadata', restoreProgress);
      player.on('canplay', restoreProgress);
      player.on('ready', () => {
        restoreProgress();
      });

      // بررسی وضعیت در صورتی که مدیا قبلاً لود شده باشد
      if (audioRef.current && audioRef.current.readyState >= 1) {
        restoreProgress();
      }

      // ذخیره پیشرفت هر ۵ ثانیه (0, 5, 10, 15, ...)
      let lastSavedSecond = -1;
      player.on('timeupdate', () => {
        // اگر هنوز restore نشده، timeupdate را نادیده می‌گیریم
        // تا مانع از overwrite شدن localStorage با مقدار ۰ نشویم
        if (!hasRestored) return;

        const currentTime = player.currentTime;
        const currentSecond = Math.floor(currentTime);

        // فقط زمانی ذخیره کن که به مضرب 5 جدیدی رسیده باشیم
        if (storageKey && currentSecond > 0 && currentSecond % 5 === 0 && currentSecond !== lastSavedSecond) {
          localStorage.setItem(storageKey, currentTime.toString());
          lastSavedSecond = currentSecond;
        }
      });

      // ذخیره‌سازی هنگام جلو/عقب زدن کاربر (seeked)
      player.on('seeked', () => {
        if (!hasRestored) return;
        if (storageKey && player.currentTime > 0) {
          localStorage.setItem(storageKey, player.currentTime.toString());
        }
      });

      // ذخیره‌سازی فوری هنگام توقف (pause/stop)
      player.on('pause', () => {
        if (!hasRestored) return;
        if (storageKey && player.currentTime > 0) {
          localStorage.setItem(storageKey, player.currentTime.toString());
        }
      });

      // ذخیره‌سازی هنگام بستن/رفرش صفحه (مهم برای گوشی)
      const handleBeforeUnload = () => {
        if (!hasRestored) return;
        const ct = player.currentTime;
        if (storageKey && ct > 0) localStorage.setItem(storageKey, ct.toString());
      };
      // visibilitychange برای زمانی که تب مرورگر یا اپ گوشی به پس‌زمینه می‌رود
      const handleVisibilityChange = () => {
        if (document.visibilityState === 'hidden' && hasRestored) {
          const ct = player.currentTime;
          if (storageKey && ct > 0) localStorage.setItem(storageKey, ct.toString());
        }
      };

      // ذخیره ref ها جهت دسترسی در cleanup خارج از این async scope
      beforeUnloadRef.current = handleBeforeUnload;
      visibilityRef.current = handleVisibilityChange;

      window.addEventListener('beforeunload', handleBeforeUnload);
      document.addEventListener('visibilitychange', handleVisibilityChange);

      // پاکسازی لوکال استوریج در صورت اتمام کامل صوت
      player.on('ended', () => {
        if (storageKey) {
          localStorage.removeItem(storageKey);
        }
        window.removeEventListener('beforeunload', handleBeforeUnload);
        document.removeEventListener('visibilitychange', handleVisibilityChange);
        beforeUnloadRef.current = null;
        visibilityRef.current = null;
      });
    };

    initPlyr();

    // Cleanup
    return () => {
      // حذف event listeners با استفاده از ref (چون handlers داخل async scope بودند)
      if (beforeUnloadRef.current) {
        window.removeEventListener('beforeunload', beforeUnloadRef.current);
        beforeUnloadRef.current = null;
      }
      if (visibilityRef.current) {
        document.removeEventListener('visibilitychange', visibilityRef.current);
        visibilityRef.current = null;
      }
      if (playerRef.current) {
        // ذخیره آخرین زمان قبل از destroy
        try {
          const ct = playerRef.current.currentTime;
          const cleanLessonId = lessonId ? String(lessonId).replace('-video', '').replace('-audio', '') : null;
          const activeStorageKey = customStorageKey || (courseId && cleanLessonId ? `media_progress_c${courseId}_l${cleanLessonId}` : null);
          if (ct > 0 && activeStorageKey) {
            localStorage.setItem(activeStorageKey, ct.toString());
          }
        } catch (e) {}
        playerRef.current.destroy();
        playerRef.current = null;
      }
    };
  }, [src, courseId, lessonId, customStorageKey, autoplay]);

  const phone = user?.phoneNumber || user?.phone || '';
  const name = user?.name || [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim() || '';
  const userIdentifier = phone || name || (user?.id ? `ID: ${user.id}` : null);

  return (
    <div
      className={`audioKipper ${className}`.trim()}
      style={{ width: '100%', padding, position: 'relative', userSelect: 'none' }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <audio
        ref={audioRef}
        preload="metadata"
        controlsList="nodownload"
        onContextMenu={(e) => e.preventDefault()}
      >
        <source src={src} type={src?.includes('.m3u8') ? 'application/x-mpegURL' : 'audio/mp3'} />
      </audio>
      
    </div>
  );
}
