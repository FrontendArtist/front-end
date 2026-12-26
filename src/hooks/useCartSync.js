import { useEffect, useRef } from "react";
import { useSession } from "next-auth/react";
import { useCartStore, selectCouponPending, normalizeCartRevision } from "@/store/useCartStore";
import { fetchProfileCartData, updateProfileCartData } from "@/lib/client/profileClientApi";
import { isIranianPhoneNumber } from "@/lib/phoneUtils";
import { useAccountOrderItems } from '@/hooks/useAccountOrders';
import { isOrderPaid } from "@/lib/constants/orderConstants";

const useCartSync = () => {
  const { data: session, status } = useSession();
  const orders = useAccountOrderItems();

  const cartState = useCartStore((state) => state);
  const items = cartState.items;

  const timeoutRef = useRef(null);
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
    syncedServerEmptyUserRef.current = null;
    useCartStore.setState({ hydratedUserId: null });
    const syncFromServer = async () => {
      if (status !== 'authenticated' || !userId) return;
      const initialSyncRevision = useCartStore.getState().cartSyncRevision;
      try {
        const profile = await fetchProfileCartData(true, userId);
        if (!active || !profile || String(useCartStore.getState().userId) !== String(userId)) return;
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
    syncFromServer();
    const retry = () => {
      syncFromServer();
    };
    window.addEventListener('online', retry);
    window.addEventListener('focus', retry);
    return () => { active = false; window.removeEventListener('online', retry); window.removeEventListener('focus', retry); };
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

  }, [session, orders, status, hydratedUserId]);

  // ۳. منطق DEBOUNCE SAVE
  useEffect(() => {
    if (status !== 'authenticated' || !userId || hydratedUserId !== userId) return;

    if (timeoutRef.current) clearTimeout(timeoutRef.current);

    const snapshot = useCartStore.getState();
    const hasRevisionSynced = !snapshot.pendingCartSync && snapshot.cartRevision !== null;
    const isSyncedEmpty = !snapshot.pendingCartSync && (snapshot.items || []).length === 0 && syncedServerEmptyUserRef.current === userId;
    if (hasRevisionSynced || isSyncedEmpty) return;

    timeoutRef.current = setTimeout(async () => {
      try {
        const currentCart = useCartStore.getState();
        if (currentCart.hydratedUserId !== userId) return;
        const currentItems = currentCart.items || [];
        const savedSyncRevision = currentCart.cartSyncRevision;
        const localRevision = normalizeCartRevision(currentCart.cartRevision);
        if (!currentCart.pendingCartSync && localRevision !== null) return;
        if (!currentCart.pendingCartSync && currentItems.length === 0 && syncedServerEmptyUserRef.current === userId) return;

        let response = null;
        if (currentItems.length === 0) {
          response = await updateProfileCartData(null, userId);
        } else {
          const cartDataPayload = {
            state: {
              items: currentItems,
              totalPrice: currentCart.totalPrice,
              itemsCount: currentItems.length,
            },
            version: currentCart.version || 0,
            revision: localRevision ?? 0,
            updatedAt: new Date().toISOString(),
          };

          response = await updateProfileCartData(cartDataPayload, userId);
        }

        if (response === null) return;

        const latest = useCartStore.getState();
        if (String(latest.userId) === String(userId) && latest.cartSyncRevision === savedSyncRevision) {
          if (currentItems.length === 0) {
            syncedServerEmptyUserRef.current = userId;
            useCartStore.setState({ pendingCartSync: false, cartRevision: null });
          } else {
            syncedServerEmptyUserRef.current = null;
            const serverRevision = normalizeCartRevision(response?.cartData?.revision);
            useCartStore.setState({
              pendingCartSync: false,
              cartRevision: serverRevision !== null ? serverRevision : (localRevision ?? 0),
            });
          }
        }
      } catch (error) {
        console.error("Silent Sync Failed:", error);
      }
    }, 2000);

    return () => clearTimeout(timeoutRef.current);
  }, [items, pendingCartSync, status, userId, hydratedUserId]);
};

export default useCartSync;
