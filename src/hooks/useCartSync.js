import { useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { useCartStore, selectCouponPending, normalizeCartRevision, selectTotalPrice } from "@/store/useCartStore";
import { fetchProfileCartData, updateProfileCartData } from "@/lib/client/profileClientApi";
import { isIranianPhoneNumber } from "@/lib/phoneUtils";
import { useAccountOrderItems } from '@/hooks/useAccountOrders';
import { isOrderPaid } from "@/lib/constants/orderConstants";

import { GUEST_CART_KEY, SERVER_CART_EVENT_KEY } from '@/lib/cartSyncMerge';

const useCartSync = () => {
  const { data: session, status } = useSession();
  const orders = useAccountOrderItems();

  const cartState = useCartStore((state) => state);
  const items = cartState.items;

  const timeoutRef = useRef(null);
  const savingRef = useRef(null);
  const refreshRef = useRef(null);
  const refreshNeededRef = useRef(false);

  const [retryVersion, setRetryVersion] = useState(0);

  const syncedServerEmptyUserRef = useRef(null);
  const hydratedUserId = useCartStore((state) => state.hydratedUserId);
  const pendingCartSync = useCartStore((state) => state.pendingCartSync);
  const userId = session?.user?.id;

  // تغییر اقلام یا هویت، مبلغ قبلی را بی‌اعتبار می‌کند؛ برای دوره کامل، بررسی با قیمت معتبر سبد انجام می‌شود.
  useEffect(() => {
    const current = useCartStore.getState();
    if (selectCouponPending(current)) current.validateCoupon(current.appliedCoupon.code, { preserveOnExhausted: true });
  }, [items, cartState.appliedCoupon?.code, cartState.userId]);

  // ۰. بروزرسانی قیمت‌های سبد بر اساس وضعیت کاربر (ایرانی یا خارجی)
  useEffect(() => {
    const isForeign = Boolean(
      session?.user?.is_foreigner || 
      (session?.user?.phoneNumber && !isIranianPhoneNumber(session.user.phoneNumber))
    );
    useCartStore.getState().updateUserPricing(isForeign);
  }, [session]);

  // دریافت اولیه باید پیش از هر ذخیره انجام شود؛ پاسخ قدیمی حق بازنویسی تغییر کاربر را ندارد.
  useEffect(() => {
    let active = true;
    // A request from an earlier login must not own the new session, even for the same user ID.
    savingRef.current = null;
    refreshNeededRef.current = false;
    syncedServerEmptyUserRef.current = null;
    useCartStore.setState({ hydratedUserId: null });
    const syncFromServer = async () => {
      if (!active || status !== 'authenticated' || !userId || String(useCartStore.getState().userId) !== String(userId)) return;
      if (savingRef.current?.userId === userId) { refreshNeededRef.current = true; return; }
      const attempt = useCartStore.getState().cartWriteInFlight;
      if (attempt && String(attempt.userId) === String(userId)) {
        useCartStore.setState({ hydratedUserId: userId });
        setRetryVersion(v => v + 1);
        return;
      }

      const initialSyncRevision = useCartStore.getState().cartSyncRevision;
      try {
        const profile = await fetchProfileCartData(true, userId);
        if (!active || !profile || savingRef.current?.userId === userId || (profile.id != null && String(profile.id) !== String(userId)) || String(useCartStore.getState().userId) !== String(userId)) return;
        const result = useCartStore.getState().applyServerCart(profile.cartData, {
          expectedSyncRevision: initialSyncRevision,
        });
        if (result?.applied) {
          if (timeoutRef.current) {
            clearTimeout(timeoutRef.current);
            timeoutRef.current = null;
          }
          syncedServerEmptyUserRef.current = result.cleared ? userId : null;
        }
        useCartStore.setState({ hydratedUserId: userId });
      } catch (error) {
        console.error('دریافت سبد خرید انجام نشد؛ ذخیره تا بازیابی متوقف می‌ماند.', error);
      }
    };
    refreshRef.current = syncFromServer;
    syncFromServer();
    const retry = () => {
      syncFromServer();
    };
    const onStorage = (event) => {
      if (status === 'unauthenticated' && event.key === GUEST_CART_KEY) useCartStore.getState().syncGuestCart();
      if (status === 'authenticated' && event.key === SERVER_CART_EVENT_KEY && event.newValue?.startsWith(`${userId}:`)) syncFromServer();
    };
    if (status === 'unauthenticated') useCartStore.getState().syncGuestCart();
    window.addEventListener('storage', onStorage);
    window.addEventListener('online', retry);
    window.addEventListener('focus', retry);
    return () => { active = false; savingRef.current = null; refreshNeededRef.current = false; window.removeEventListener('storage', onStorage); window.removeEventListener('online', retry); window.removeEventListener('focus', retry); };
  }, [status, userId]);

  // ۲. پاکسازی دائمی و آنی دوره‌ها و فصل‌های خریداری‌شده پس از پرداخت آنلاین یا تغییر وضعیت کاربر
  useEffect(() => {
    if (status !== 'authenticated' || String(useCartStore.getState().userId) !== String(userId)) return;

    const enrolledCourses = (session?.user?.enrolledCourses || []).map(Number);
    const enrolledSlugs = [...(session?.user?.enrolledSlugs || [])];
    const enrolledChapters = (session?.user?.enrolledChapters || []).map(Number);

    // افزودن اقلام سفارشات پرداخت‌شده جهت تضمین حذف آنی دوره‌ها حتی پیش از رفرش توکن NextAuth
    (orders || []).forEach((order) => {
      if (!isOrderPaid(order)) return;
      const orderItems = order.items || order.attributes?.items || [];
      orderItems.forEach((oi) => {
        if (!oi.chapterId && oi.type !== 'chapter' && (oi.type === 'course' || oi.__component === 'order.course-order-item')) {
          const cId = Number(oi.courseId || oi.id);
          if (cId) enrolledCourses.push(cId);
          if (oi.slug) enrolledSlugs.push(oi.slug);
        }
        if (oi.type === 'chapter' || (oi.__component === 'order.course-order-item' && oi.chapterId)) {
          const chapId = Number(oi.chapterId || (typeof oi.id === 'string' ? oi.id.replace('chapter-', '') : oi.id));
          if (chapId) enrolledChapters.push(chapId);
        }
      });
    });

    useCartStore.getState().removePaidCoursesAndChapters({
      courseIds: enrolledCourses,
      courseSlugs: enrolledSlugs,
      chapterIds: enrolledChapters,
    });

  }, [session, orders, status, hydratedUserId, items]);

  // ۳. منطق DEBOUNCE SAVE
  useEffect(() => {
    if (status !== 'authenticated' || !userId || hydratedUserId !== userId) return;

    if (timeoutRef.current) clearTimeout(timeoutRef.current);

    const snapshot = useCartStore.getState();
    const hasRevisionSynced = !snapshot.pendingCartSync && snapshot.cartRevision !== null;
    const isSyncedEmpty = !snapshot.pendingCartSync && (snapshot.items || []).length === 0 && syncedServerEmptyUserRef.current === userId;
    if (hasRevisionSynced || isSyncedEmpty) return;

    timeoutRef.current = setTimeout(async () => {
      if (savingRef.current?.userId === userId) return;
      const save = { userId };
      savingRef.current = save;
      try {
        const currentCart = useCartStore.getState();
        if (currentCart.hydratedUserId !== userId || String(currentCart.userId) !== String(userId)) return;
        if (currentCart.needsServerRebase && !currentCart.cartWriteInFlight) {
          const latest = await fetchProfileCartData(true, userId);
          if (savingRef.current === save && latest && String(useCartStore.getState().userId) === String(userId) && (latest.id == null || String(latest.id) === String(userId))) {
            useCartStore.getState().applyServerCart(latest.cartData, { afterPurchase: true });
          }
          return;
        }
        const currentItems = currentCart.items || [];
        const savedSyncRevision = currentCart.cartSyncRevision;
        const localRevision = normalizeCartRevision(currentCart.cartRevision);
        if (!currentCart.pendingCartSync && localRevision !== null) return;
        if (!currentCart.pendingCartSync && currentItems.length === 0 && syncedServerEmptyUserRef.current === userId) return;

        const cartDataPayload = {
          mutationId: globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`,
          state: { items: currentItems, totalPrice: selectTotalPrice(currentCart), itemsCount: currentItems.length },
          version: currentCart.version || 0,
          revision: localRevision,
        };

        const attempt = currentCart.cartWriteInFlight && String(currentCart.cartWriteInFlight.userId) === String(userId)
          ? currentCart.cartWriteInFlight
          : { userId, payload: cartDataPayload, items: currentItems, syncRevision: savedSyncRevision };
        useCartStore.setState({ cartWriteInFlight: attempt });
        const response = await updateProfileCartData(attempt.payload, userId);
        const latestCart = useCartStore.getState();
        if (response === null || savingRef.current !== save || latestCart.cartWriteInFlight !== attempt || String(latestCart.userId) !== String(userId)) return;

        if (response.conflict) {
          useCartStore.getState().applyServerCart(response.cartData);
        } else {
          useCartStore.getState().acknowledgeCartSave(attempt.items, attempt.syncRevision, response.cartData);
          syncedServerEmptyUserRef.current = currentItems.length === 0 ? userId : null;
          try { localStorage.setItem(SERVER_CART_EVENT_KEY, `${userId}:${Date.now()}:${Math.random()}`); } catch { /* browser storage unavailable */ }
        }
        useCartStore.getState().finishCartWrite();
      } catch (error) {
        console.error("Silent Sync Failed:", error);
      } finally {
        if (savingRef.current === save) {
          savingRef.current = null;
          if (refreshNeededRef.current) { refreshNeededRef.current = false; refreshRef.current?.(); }
        }
      }
    }, 2000);

    return () => clearTimeout(timeoutRef.current);
  }, [items, pendingCartSync, status, userId, hydratedUserId, retryVersion]);
};

export default useCartSync;
