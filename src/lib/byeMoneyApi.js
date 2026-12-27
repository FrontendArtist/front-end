/**
 * ByeMoney Courses Purchase & TopUp API Client
 * 
 * مدیریت درخواست‌های خرید دوره و ثبت درخواست شارژ (TopUp) از طریق سامانه مالی ByeMoney
 */

import { BYEMONEY_API_URL } from './byeMoneySync.js';

/**
 * خرید یک دوره تکی با واحد پولی نور
 * 
 * @param {object} params
 * @param {string} params.externalCourseId - شناسه یکتای دوره در سامانه (منحصراً documentId در استراپی)
 * @param {string} params.jwt - توکن احراز هویت کاربر در سشن
 * @returns {Promise<{
 *   success: boolean,
 *   data?: { purchaseId: string, externalCourseId: string, courseTitle: string, priceInNoor: number, status: 'NotificationSent'|'NotificationFailed'|string, purchasedAtUtc: string },
 *   error?: string,
 *   conflict?: boolean,
 *   insufficientBalance?: boolean,
 *   insufficientDetails?: { currentBalanceInNoor: number, priceInNoor: number, shortfallInNoor: number, shortfallInRial: number, shortfallInToman: number },
 *   unauthorized?: boolean,
 *   notFound?: boolean
 * }>}
 */
export async function purchaseCourseWithByeMoney({ externalCourseId, externalCourseIds, jwt }) {
  if (!jwt) {
    return {
      success: false,
      unauthorized: true,
      error: 'نشست کاربری نامعتبر است. لطفاً مجدداً وارد شوید.',
    };
  }

  // پشتیبانی همزمان از آرایه شناسه‌ها و شناسه تکی جهت سازگاری کامل به عقب
  let ids = [];
  if (Array.isArray(externalCourseIds)) {
    ids = externalCourseIds
      .map(id => (typeof id === 'string' ? id.trim() : String(id || '')))
      .filter(Boolean);
  } else if (externalCourseId && typeof externalCourseId === 'string' && externalCourseId.trim()) {
    ids = [externalCourseId.trim()];
  }

  if (ids.length === 0) {
    return {
      success: false,
      error: 'شناسه یکتای دوره‌ها (documentId) معتبر نیست.',
    };
  }

  const endpoint = `${BYEMONEY_API_URL}/api/courses/purchase`;

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${jwt}`,
      },
      body: JSON.stringify({
        externalCourseIds: ids,
      }),
    });

    // 200 OK: خرید با موفقیت ثبت شد
    if (response.status === 200) {
      const data = await response.json();
      return {
        success: true,
        data, // شامل فیلد status با مقادیر "NotificationSent" یا "NotificationFailed"
      };
    }

    // 401: انقضای توکن نشست کاربری
    if (response.status === 401) {
      return {
        success: false,
        unauthorized: true,
        error: 'نشست کاربری شما منقضی شده است. لطفاً مجدداً وارد حساب کاربری خود شوید.',
      };
    }

    // استخراج بدنه خطای ساختاریافته از پاسخ سرور
    let errorJson = null;
    let errorsList = [];
    try {
      errorJson = await response.json();
      if (Array.isArray(errorJson.errors)) {
        errorsList = errorJson.errors
          .map(e => {
            if (typeof e === 'string') return e;
            if (typeof e === 'object' && e !== null) {
              return e.message || e.errorMessage || e.description || '';
            }
            return '';
          })
          .filter(Boolean);
      } else if (typeof errorJson.error === 'string') {
        errorsList = [errorJson.error];
      } else if (typeof errorJson.message === 'string') {
        errorsList = [errorJson.message];
      }
    } catch {
      const rawText = await response.text().catch(() => '');
      if (rawText) errorsList = [rawText];
    }

    const firstErrorMsg = errorsList[0] || '';

    // تابع کمکی برای یافتن شیء خطا بر اساس کد خطا از بدنه یا آرایه errors
    const findErrorObj = (code) => {
      if (!errorJson) return null;
      const targetCode = String(code).toUpperCase();
      if (String(errorJson.errorCode || errorJson.ErrorCode || '').toUpperCase() === targetCode) {
        return errorJson;
      }
      if (Array.isArray(errorJson.errors)) {
        const found = errorJson.errors.find(
          e => e && typeof e === 'object' && String(e.errorCode || e.ErrorCode || '').toUpperCase() === targetCode
        );
        if (found) return found;
      }
      if (errorJson.errors && typeof errorJson.errors === 'object' && !Array.isArray(errorJson.errors)) {
        if (String(errorJson.errors.errorCode || errorJson.errors.ErrorCode || '').toUpperCase() === targetCode) {
          return errorJson.errors;
        }
      }
      return null;
    };

    // 409 Conflict یا خطای مالکیت قبلی دوره
    const alreadyOwnedObj = findErrorObj('ALREADY_OWNED');
    const isAlreadyOwned =
      response.status === 409 ||
      Boolean(alreadyOwnedObj) ||
      errorsList.some(msg =>
        msg.includes('قبلاً این دوره') ||
        msg.includes('قبلاً این دوره آموزشی را خریداری کرده‌اید') ||
        msg.includes('شما قبلاً این دوره')
      );

    if (isAlreadyOwned) {
      return {
        success: false,
        conflict: true,
        error: alreadyOwnedObj?.message || firstErrorMsg || 'شما قبلاً این دوره آموزشی را خریداری کرده‌اید.',
      };
    }

    // 404 Not Found: دوره در سامانه یافت نشد
    if (response.status === 404) {
      return {
        success: false,
        notFound: true,
        error: firstErrorMsg || 'دوره مورد نظر در سامانه یافت نشد.',
      };
    }

    // بررسی خطای ساختاریافته کسری موجودی نور بر اساس قرارداد جدید بک‌اند ByeMoney
    // قرارداد: errorCode: INSUFFICIENT_NOOR_BALANCE همراه با ارقام مشخص کسری و قیمت
    const insufficientObj =
      findErrorObj('INSUFFICIENT_NOOR_BALANCE') ||
      (Array.isArray(errorJson?.errors)
        ? errorJson.errors.find(
            e =>
              e &&
              typeof e === 'object' &&
              (e.CurrentBalanceInNoor !== undefined ||
                e.currentBalanceInNoor !== undefined ||
                e.ShortfallInNoor !== undefined ||
                e.shortfallInNoor !== undefined)
          )
        : null) ||
      (errorJson?.CurrentBalanceInNoor !== undefined || errorJson?.ShortfallInNoor !== undefined ? errorJson : null);

    if (response.status === 400 && insufficientObj) {
      const currentBalanceInNoor = Number(
        insufficientObj.currentBalanceInNoor ??
        insufficientObj.CurrentBalanceInNoor ??
        errorJson?.currentBalanceInNoor ??
        errorJson?.CurrentBalanceInNoor ??
        0
      );
      const priceInNoor = Number(
        insufficientObj.priceInNoor ??
        insufficientObj.PriceInNoor ??
        errorJson?.priceInNoor ??
        errorJson?.PriceInNoor ??
        0
      );
      const shortfallInNoor = Number(
        insufficientObj.shortfallInNoor ??
        insufficientObj.ShortfallInNoor ??
        errorJson?.shortfallInNoor ??
        errorJson?.ShortfallInNoor ??
        0
      );
      const shortfallInRial = Number(
        insufficientObj.shortfallInRial ??
        insufficientObj.ShortfallInRial ??
        errorJson?.shortfallInRial ??
        errorJson?.ShortfallInRial ??
        0
      );

      const rawPendingItems =
        insufficientObj.pendingItems ??
        insufficientObj.PendingItems ??
        errorJson?.pendingItems ??
        errorJson?.PendingItems ??
        [];

      const pendingItems = Array.isArray(rawPendingItems) ? rawPendingItems : [];

      return {
        success: false,
        insufficientBalance: true,
        pendingItems,
        insufficientDetails: {
          currentBalanceInNoor,
          priceInNoor,
          shortfallInNoor,
          shortfallInRial,
          shortfallInToman: shortfallInRial ? Math.round(shortfallInRial / 10) : 0,
        },
        error:
          insufficientObj.message ||
          insufficientObj.errorMessage ||
          (errorJson.title && errorJson.title !== 'خطای اعتبارسنجی' ? errorJson.title : '') ||
          'موجودی کیف نور برای خرید این دوره‌ها کافی نیست.',
      };
    }

    // سایر خطاهای اعتبارسنجی یا سرور
    return {
      success: false,
      error: errorsList.join(' - ') || errorJson?.title || `خطا در پردازش درخواست خرید (کد خطا: ${response.status})`,
    };
  } catch (networkError) {
    console.error('[ByeMoney Purchase Error]:', networkError);
    return {
      success: false,
      error: 'خطا در برقراری ارتباط با سامانه پرداخت ByeMoney. لطفاً اتصال اینترنت خود را بررسی نمایید.',
    };
  }
}

/**
 * ایجاد درخواست افزایش اعتبار کارت‌به‌کارت (TopUp Request) در سامانه ByeMoney
 * با پیوست مشخصات دوره معلق جهت تکمیل خودکار خرید پس از تایید واریز
 * 
 * @param {object} params
 * @param {number} params.amountInNoor - مقدار نور درخواستی برای شارژ
 * @param {object} [params.pendingItems] - اقلام در انتظار خرید
 * @param {string} params.jwt - توکن احراز هویت
 * @returns {Promise<{ success: boolean, data?: object, isMocked?: boolean, error?: string, unauthorized?: boolean }>}
 */
export async function createTopUpRequestWithByeMoney({ amountInNoor, pendingItems, jwt }) {
  if (!jwt) {
    return {
      success: false,
      unauthorized: true,
      error: 'نشست کاربری نامعتبر است. لطفاً مجدداً وارد شوید.',
    };
  }

  const endpoint = `${BYEMONEY_API_URL}/api/topup/requests`;
  const resolvedPendingItems = Array.isArray(pendingItems) ? pendingItems : [];

  const requestBody = {
    amount: Number(amountInNoor),
    paymentMethod: 2, // PaymentMethod.CardToCard = 2
    pendingItems: resolvedPendingItems,
  };

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${jwt}`,
      },
      body: JSON.stringify(requestBody),
    });

    if (response.ok) {
      const data = await response.json();
      
      // باطل‌سازی خودکار کش نرخ نمایشی جهت همگام‌سازی بعد از ثبت شارژ
      try {
        const { invalidateConversionRateCache } = await import('@/context/DisplayRateContext');
        invalidateConversionRateCache?.();
      } catch {}

      const respAmountRial = data.amountInRial ?? data.amountRial ?? (data.rialPerNoor ? Number(amountInNoor) * Number(data.rialPerNoor) : null);
      const respAmountToman = data.amountInToman ?? (respAmountRial ? Math.round(respAmountRial / 10) : null);

      return {
        success: true,
        data: {
          topUpRequestId: data.topUpRequestId || data.TopUpRequestId,
          clientReferenceId: data.clientReferenceId || data.ClientReferenceId,
          amountInNoor: Number(amountInNoor),
          amountInRial: respAmountRial,
          amountInToman: respAmountToman,
          rialPerNoor: data.rialPerNoor ?? data.RialPerNoor ?? null,
        },
      };
    }

    const errJson = await response.json().catch(() => ({}));
    let topUpErrMsg = '';
    if (Array.isArray(errJson.errors)) {
      topUpErrMsg = errJson.errors
        .map(e => (typeof e === 'object' && e ? (e.message || e.errorMessage || e.description || '') : e))
        .filter(Boolean)
        .join(' - ');
    }
    return {
      success: false,
      error: topUpErrMsg || errJson.message || errJson.error || (errJson.title !== 'خطای اعتبارسنجی' ? errJson.title : '') || `خطا در ثبت درخواست شارژ (کد ${response.status})`,
    };
  } catch (netErr) {
    console.error('[ByeMoney TopUp API Error]:', netErr);
    return {
      success: false,
      error: 'خطا در برقراری ارتباط با سامانه پرداخت ByeMoney. لطفاً اتصال اینترنت خود را بررسی نمایید.',
    };
  }
}

/**
 * دریافت موجودی واقعی کیف نور کاربر از سامانه ByeMoney
 * اندپوینت: GET /api/wallet/balance
 * 
 * @param {object} params
 * @param {string} params.jwt - توکن احراز هویت
 * @returns {Promise<{ success: boolean, balance: number, giftBalance?: number, currency: string, error?: string, unauthorized?: boolean }>}
 */
export async function getWalletBalanceWithByeMoney({ jwt }) {
  if (!jwt) {
    return {
      success: false,
      unauthorized: true,
      balance: 0,
      currency: 'Noor',
      error: 'نشست کاربری نامعتبر است. لطفاً مجدداً وارد شوید.',
    };
  }

  const endpoint = `${BYEMONEY_API_URL}/api/wallet/balance`;

  try {
    const response = await fetch(endpoint, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${jwt}`,
      },
      cache: 'no-store',
    });

    if (response.status === 401) {
      return {
        success: false,
        unauthorized: true,
        balance: 0,
        currency: 'Noor',
        error: 'نشست کاربری منقضی شده است.',
      };
    }

    if (response.ok) {
      const data = await response.json();
      return {
        success: true,
        balance: Number(data.balance ?? 0),
        giftBalance: Number(data.giftBalance ?? 0),
        currency: data.currency || 'Noor',
      };
    }

    const errJson = await response.json().catch(() => ({}));
    return {
      success: false,
      balance: 0,
      currency: 'Noor',
      error: errJson.message || errJson.error || `خطا در دریافت موجودی (کد ${response.status})`,
    };
  } catch (err) {
    console.error('[ByeMoney Get Wallet Balance Error]:', err);
    return {
      success: false,
      balance: 0,
      currency: 'Noor',
      error: 'خطا در برقراری ارتباط با سامانه پرداخت ByeMoney.',
    };
  }
}

/**
 * استعلام وضعیت دسترسی/خرید دوره در ByeMoney جهت بازاعتبارسنجی (Revalidation)
 * 
 * @param {object} params
 * @param {string} params.externalCourseId
 * @param {string} params.jwt
 * @returns {Promise<{ isEnrolled: boolean, status: string }>}
 */
export async function checkCoursePurchaseStatusWithByeMoney({ externalCourseId, jwt }) {
  if (!jwt || !externalCourseId) {
    return { isEnrolled: false, status: 'unknown' };
  }

  const endpoint = `${BYEMONEY_API_URL}/api/courses/${encodeURIComponent(externalCourseId)}/status`;

  try {
    const res = await fetch(endpoint, {
      headers: {
        Authorization: `Bearer ${jwt}`,
      },
      cache: 'no-store',
    });

    if (res.ok) {
      const data = await res.json();
      return {
        isEnrolled: Boolean(data.isEnrolled || data.hasAccess || data.status === 'Completed'),
        status: data.status || (data.isEnrolled ? 'Completed' : 'Pending'),
      };
    }

    return { isEnrolled: false, status: 'unconfirmed' };
  } catch {
    return { isEnrolled: false, status: 'unconfirmed' };
  }
}

/**
 * استعلام وضعیت دسترسی/خرید چند دوره در ByeMoney جهت بازاعتبارسنجی سبد
 * 
 * @param {object} params
 * @param {string[]} params.externalCourseIds
 * @param {string} params.jwt
 * @returns {Promise<{ allEnrolled: boolean, enrolledIds: string[], status: string }>}
 */
export async function checkCoursesPurchaseStatusWithByeMoney({ externalCourseIds, jwt }) {
  if (!jwt || !Array.isArray(externalCourseIds) || externalCourseIds.length === 0) {
    return { allEnrolled: false, enrolledIds: [], status: 'unknown' };
  }

  try {
    const results = await Promise.all(
      externalCourseIds.map(async (id) => {
        const res = await checkCoursePurchaseStatusWithByeMoney({ externalCourseId: id, jwt });
        return { id, isEnrolled: Boolean(res.isEnrolled), status: res.status };
      })
    );

    const enrolledIds = results.filter(r => r.isEnrolled).map(r => r.id);
    const allEnrolled = enrolledIds.length === externalCourseIds.length;

    return {
      allEnrolled,
      enrolledIds,
      status: allEnrolled ? 'Completed' : (enrolledIds.length > 0 ? 'PartiallyCompleted' : 'Pending'),
    };
  } catch (err) {
    console.warn('[ByeMoney checkCoursesPurchaseStatus error]:', err);
    return { allEnrolled: false, enrolledIds: [], status: 'unconfirmed' };
  }
}

/**
 * تأیید فیش واریزی و درخواست شارژ (TopUp) در پنل مدیریت ByeMoney
 * اندپوینت: POST /api/admin/topups/{id:guid}/confirm
 * 
 * @param {object} params
 * @param {string} params.topUpId - شناسه یکتای درخواست شارژ (GUID)
 * @param {string} [params.jwt] - توکن احراز هویت ادمین
 * @returns {Promise<{ success: boolean, data?: any, error?: string, status?: number }>}
 */
export async function confirmTopUpWithByeMoney({ topUpId, confirmedAmount, externalTransactionId, jwt }) {
  if (!topUpId || typeof topUpId !== 'string' || !topUpId.trim()) {
    return { success: false, error: 'شناسه تاپ‌آپ (GUID) نامعتبر است.' };
  }

  const cleanId = topUpId.trim();
  const endpoint = `${BYEMONEY_API_URL}/api/admin/topups/${encodeURIComponent(cleanId)}/confirm`;

  const requestBody = {
    externalTransactionId: externalTransactionId || `TRX-${Date.now()}`,
    confirmedAmount: Number(confirmedAmount || 0),
  };

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(jwt ? { Authorization: `Bearer ${jwt}` } : {}),
      },
      body: JSON.stringify(requestBody),
    });

    if (response.ok) {
      const data = await response.json().catch(() => ({}));
      return { success: true, data };
    }

    const errJson = await response.json().catch(() => ({}));
    const errText =
      errJson.message ||
      errJson.error ||
      (Array.isArray(errJson.errors) ? errJson.errors.join(' - ') : '') ||
      `خطای سرور سامانه مالی (کد ${response.status})`;

    return { success: false, error: errText, status: response.status };
  } catch (err) {
    console.error('[ByeMoney Confirm TopUp Error]:', err);
    return { success: false, error: 'خطا در برقراری ارتباط با سرور سامانه مالی.' };
  }
}

/**
 * رد فیش واریزی و درخواست شارژ (TopUp) در پنل مدیریت ByeMoney
 * اندپوینت: POST /api/admin/topups/{id:guid}/reject
 * 
 * @param {object} params
 * @param {string} params.topUpId - شناسه یکتای درخواست شارژ (GUID)
 * @param {string} [params.reason] - علت رد فیش/واریز
 * @param {string} [params.jwt] - توکن احراز هویت ادمین
 * @returns {Promise<{ success: boolean, data?: any, error?: string, status?: number }>}
 */
export async function rejectTopUpWithByeMoney({ topUpId, reason, jwt }) {
  if (!topUpId || typeof topUpId !== 'string' || !topUpId.trim()) {
    return { success: false, error: 'شناسه تاپ‌آپ (GUID) نامعتبر است.' };
  }

  const cleanId = topUpId.trim();
  const endpoint = `${BYEMONEY_API_URL}/api/admin/topups/${encodeURIComponent(cleanId)}/reject`;

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(jwt ? { Authorization: `Bearer ${jwt}` } : {}),
      },
      body: JSON.stringify({
        reason: reason || '',
        rejectionReason: reason || '',
      }),
    });

    if (response.ok) {
      const data = await response.json().catch(() => ({}));
      return { success: true, data };
    }

    const errJson = await response.json().catch(() => ({}));
    const errText =
      errJson.message ||
      errJson.error ||
      (Array.isArray(errJson.errors) ? errJson.errors.join(' - ') : '') ||
      `خطای سرور سامانه مالی (کد ${response.status})`;

    return { success: false, error: errText, status: response.status };
  } catch (err) {
    console.error('[ByeMoney Reject TopUp Error]:', err);
    return { success: false, error: 'خطا در برقراری ارتباط با سرور سامانه مالی.' };
  }
}

/**
 * دریافت مستقیم نرخ تبدیل ریال به نور از پایگاه داده سامانه ByeMoney (جدول SystemSettings)
 * اندپوینت: GET /api/settings/conversion-rate
 *
 * ⚠️ تضمین دقت مالی: هیچ نرخ پیش‌فرض یا حدسیاتی (Fallback) وجود ندارد.
 * نرخ منحصراً از دیتابیس سامانه مالی خوانده می‌شود.
 *
 * @param {object} [params]
 * @param {string} [params.jwt] - توکن احراز هویت اختیاری
 * @returns {Promise<{ success: boolean, rialPerNoor?: number, tomanPerNoor?: number, error?: string }>}
 */
export async function getConversionRateWithByeMoney({ jwt } = {}) {
  const endpoint = `${BYEMONEY_API_URL}/api/settings/conversion-rate`;
  try {
    const headers = {};
    if (jwt) headers['Authorization'] = `Bearer ${jwt}`;

    const response = await fetch(endpoint, {
      method: 'GET',
      headers,
      cache: 'no-store',
    });

    if (response.ok) {
      const data = await response.json().catch(() => ({}));
      const rialPerNoor = Number(data.rialPerNoor);
      const tomanPerNoor = Number(data.tomanPerNoor ?? (rialPerNoor ? rialPerNoor / 10 : 0));

      if (rialPerNoor > 0) {
        return {
          success: true,
          rialPerNoor,
          tomanPerNoor,
        };
      }
    }

    const errJson = await response.json().catch(() => ({}));
    return {
      success: false,
      error: errJson.error || errJson.message || `خطا در واکشی نرخ تبدیل از دیتابیس سامانه مالی (کد ${response.status})`,
    };
  } catch (err) {
    console.error('[ByeMoney getConversionRate error]:', err);
    return {
      success: false,
      error: 'خطا در ارتباط با سرور سامانه مالی جهت دریافت نرخ رسمی تبدیل.',
    };
  }
}

// حافظه موقت (Cache) پرمیژن‌های ادمین جهت جلوگیری از درخواست‌های مکرر هنگام جابه‌جایی تب‌ها
const adminPermissionsCache = new Map();
const ADMIN_PERMISSIONS_CACHE_TTL_MS = 60 * 1000; // ۶۰ ثانیه

export function clearAdminPermissionsCache(jwt) {
  if (jwt) adminPermissionsCache.delete(jwt);
  else adminPermissionsCache.clear();
}

/**
 * دریافت متمرکز کلیه مجوزها و نقش‌های ادمین در سامانه ByeMoney
 * اندپوینت: GET /api/admin/topups/permissions (یا اندپوینت متمرکز پرمیژن‌ها در فاز ارتقا)
 * 
 * @param {object} params
 * @param {string} params.jwt - توکن احراز هویت ادمین
 * @param {boolean} [params.force=false] - اجبار به فچ مجدد و نادیده گرفتن کش موقت
 * @returns {Promise<{ roles: string[], permissions: string[], isLoaded: boolean, error?: string }>}
 */
export async function getAdminCurrentUserPermissions({ jwt, force = false }) {
  if (!jwt) {
    return { roles: [], permissions: [], isLoaded: false, status: 401, error: 'نشست کاربری نامعتبر است.' };
  }

  // بررسی کش موقت ۶۰ ثانیه‌ای
  const cached = adminPermissionsCache.get(jwt);
  if (!force && cached && Date.now() - cached.timestamp < ADMIN_PERMISSIONS_CACHE_TTL_MS) {
    return cached.data;
  }

  const endpoint = `${BYEMONEY_API_URL}/api/admin/topups/permissions`;

  try {
    const response = await fetch(endpoint, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${jwt}`,
      },
      cache: 'no-store',
    });

    if (response.ok) {
      const data = await response.json().catch(() => ({}));
      
      // اگر بک‌اند فرمت مدرن آرایه permissions را فرستاد
      if (Array.isArray(data.permissions)) {
        const result = {
          roles: Array.isArray(data.roles) ? data.roles : [],
          permissions: data.permissions,
          isLoaded: true,
        };
        adminPermissionsCache.set(jwt, { timestamp: Date.now(), data: result });
        return result;
      }

      // در صورت دریافت فرمت قبلی TopUp permissions از ByeMoney:
      // فقط مجوز TopUp.Review در صورتی که فلگ canReviewTopUps یا canAssistTopUp باشد معتبر است
      const permissions = [];
      const canReview = data.canReviewTopUps ?? data.canAssistTopUp ?? false;
      if (canReview) {
        permissions.push('TopUp.Review');
      }

      const result = {
        roles: Array.isArray(data.roles) ? data.roles : [],
        permissions,
        isLoaded: true,
      };
      adminPermissionsCache.set(jwt, { timestamp: Date.now(), data: result });
      return result;
    }

    return { roles: [], permissions: [], isLoaded: false, status: response.status, error: `خطا در دریافت مجوزها (وضعیت: ${response.status})` };
  } catch (err) {
    console.error('[ByeMoney getAdminCurrentUserPermissions error]:', err);
    return { roles: [], permissions: [], isLoaded: false, status: 503, error: err.message };
  }
}

/**
 * بررسی مجوز مالی ادمین در سامانه ByeMoney جهت ثبت شارژ کارت‌به‌کارت
 * اندپوینت: GET /api/admin/topups/permissions
 * 
 * @param {object} params
 * @param {string} params.jwt - توکن احراز هویت ادمین
 * @returns {Promise<{ hasPermission: boolean, canReviewTopUps?: boolean, error?: string }>}
 */
export async function checkAdminTopUpPermissionWithByeMoney({ jwt }) {
  const result = await getAdminCurrentUserPermissions({ jwt });
  const hasPermission = result.permissions.includes('TopUp.Review');
  return {
    hasPermission,
    canReviewTopUps: hasPermission,
    status: hasPermission ? 200 : result.isLoaded ? 403 : result.status || 503,
    error: result.error,
  };
}

/**
 * تبدیل دقیق مبلغ ریالی به تومان بدون هرگونه گردکردن یا قطع اعشار
 * هر ۱ تومان معادل ۱۰ ریال است؛ بنابراین این تابع مقدار را دقیقاً بر ۱۰ تقسیم می‌کند.
 * 
 * @param {number|string} amountRial - مبلغ به ریال
 * @returns {string} معادل تومانی به صورت رشته عددی دقیق
 */
export function convertRialToTomanExact(amountRial) {
  if (amountRial === null || amountRial === undefined) return '';
  const str = String(amountRial).trim().replace(/,/g, '');
  if (!str) return '';

  if (!/^-?\d+(\.\d+)?$/.test(str)) {
    const num = Number(str);
    if (!Number.isFinite(num)) return '';
    return String(num / 10);
  }

  const isNegative = str.startsWith('-');
  const unsigned = isNegative ? str.slice(1) : str;

  const dotIndex = unsigned.indexOf('.');
  let intPart = dotIndex >= 0 ? unsigned.slice(0, dotIndex) : unsigned;
  let fracPart = dotIndex >= 0 ? unsigned.slice(dotIndex + 1) : '';

  intPart = intPart.replace(/^0+(?=\d)/, '');
  if (!intPart) intPart = '0';

  if (intPart === '0') {
    fracPart = '0' + fracPart;
  } else {
    const lastDigit = intPart.slice(-1);
    intPart = intPart.slice(0, -1);
    if (!intPart) intPart = '0';
    fracPart = lastDigit + fracPart;
  }

  fracPart = fracPart.replace(/0+$/, '');

  const result = fracPart ? `${intPart}.${fracPart}` : intPart;
  if (result === '0') return '0';
  return isNegative ? `-${result}` : result;
}

/**
 * ثبت شارژ کارت‌به‌کارت ادمین به‌نیابت از کاربر ناتوان در سامانه ByeMoney
 * اندپوینت: POST /api/admin/topups/assisted
 * 
 * @param {object} params
 * @param {string} params.beneficiaryExternalUserId - شناسه پایدار کاربر ذینفع در استرپی (documentId یا id)
 * @param {number|string} [params.amountToman] - مبلغ تراکنش به تومان (مطابق قرارداد)
 * @param {number|string} [params.amountRial] - مبلغ تراکنش به ریال (جهت سازگاری به عقب؛ با تبدیل دقیق به تومان ارسال می‌شود)
 * @param {File|Blob} [params.receipt] - تصویر فیش واریزی (اختیاری)
 * @param {string} [params.externalTransactionId] - شناسه/کد پیگیری تراکنش خارجی (اختیاری)
 * @param {string} [params.idempotencyKey] - شناسه یکتا جهت جلوگیری از تراکنش تکراری (اختیاری)
 * @param {string} params.jwt - توکن احراز هویت ادمین
 * @returns {Promise<{ success: boolean, data?: { topUpRequestId: string, clientReferenceId: string, amountNoor: number, rialPerNoor: number }, error?: string, status?: number, unauthorized?: boolean, forbidden?: boolean, conflict?: boolean }>}
 */
export async function createAdminAssistedTopUpWithByeMoney({
  beneficiaryExternalUserId,
  amountToman,
  amountRial,
  receipt,
  externalTransactionId,
  idempotencyKey,
  jwt,
}) {
  if (!jwt) {
    return { success: false, unauthorized: true, status: 401, error: 'نشست کاربری نامعتبر است. لطفاً مجدداً وارد شوید.' };
  }

  if (!beneficiaryExternalUserId || !String(beneficiaryExternalUserId).trim()) {
    return { success: false, error: 'شناسه کاربر ذینفع نامعتبر است.' };
  }

  let resolvedAmountToman = '';
  if (amountToman !== undefined && amountToman !== null && String(amountToman).trim() !== '') {
    resolvedAmountToman = String(amountToman).trim().replace(/,/g, '');
  } else if (amountRial !== undefined && amountRial !== null && String(amountRial).trim() !== '') {
    resolvedAmountToman = convertRialToTomanExact(amountRial);
  }

  const numericAmountToman = Number(resolvedAmountToman);
  if (!resolvedAmountToman || Number.isNaN(numericAmountToman) || numericAmountToman <= 0) {
    return { success: false, error: 'مبلغ شارژ باید بزرگتر از صفر باشد.' };
  }

  const key = (typeof idempotencyKey === 'string' && idempotencyKey.trim()) ||
    (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `idemp-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`);
  const endpoint = `${BYEMONEY_API_URL}/api/admin/topups/assisted`;

  const formData = new FormData();
  formData.append('BeneficiaryExternalUserId', String(beneficiaryExternalUserId).trim());
  formData.append('AmountToman', String(resolvedAmountToman));
  if (receipt) {
    formData.append('Receipt', receipt);
  }
  if (externalTransactionId && typeof externalTransactionId === 'string' && externalTransactionId.trim()) {
    formData.append('ExternalTransactionId', externalTransactionId.trim());
  }

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${jwt}`,
        'Idempotency-Key': key,
      },
      body: formData,
    });

    if (response.ok) {
      const data = await response.json().catch(() => ({}));
      try {
        const { invalidateConversionRateCache } = await import('@/context/DisplayRateContext');
        invalidateConversionRateCache?.();
      } catch {}

      return {
        success: true,
        data: {
          topUpRequestId: data.topUpRequestId || data.TopUpRequestId,
          clientReferenceId: data.clientReferenceId || data.ClientReferenceId,
          amountNoor: Number(data.amountNoor ?? data.AmountNoor ?? 0),
          rialPerNoor: Number(data.rialPerNoor ?? data.RialPerNoor ?? 0),
        },
      };
    }

    if (response.status === 401) {
      return {
        success: false,
        unauthorized: true,
        status: 401,
        error: 'نشست کاربری شما منقضی شده است. لطفاً مجدداً وارد حساب کاربری خود شوید.',
      };
    }

    if (response.status === 403) {
      return {
        success: false,
        forbidden: true,
        status: 403,
        error: 'شما مجوز مالی لازم جهت ثبت شارژ برای کاربر را در سامانه مالی ندارید.',
      };
    }

    const errJson = await response.json().catch(() => ({}));
    let errMsg = '';
    if (errJson.error) errMsg = errJson.error;
    else if (errJson.message) errMsg = errJson.message;
    else if (Array.isArray(errJson.errors)) errMsg = errJson.errors.join(' - ');

    if (response.status === 409) {
      return {
        success: false,
        conflict: true,
        status: 409,
        error: errMsg || 'تراکنش با این شناسه یکتا قبلاً با اطلاعات متفاوتی ثبت شده است.',
      };
    }

    return {
      success: false,
      status: response.status,
      error: errMsg || `خطا در پردازش شارژ کارت‌به‌کارت (کد خطا: ${response.status})`,
    };
  } catch (err) {
    console.error('[ByeMoney createAdminAssistedTopUp Error]:', err);
    return {
      success: false,
      error: 'خطا در برقراری ارتباط مستقیم با سامانه مالی. لطفاً اتصال اینترنت خود را بررسی کنید.',
    };
  }
}

/**
 * استعلام دسته‌جمعی موجودی کیف نور کاربران از سامانه ByeMoney (مخصوص ادمین)
 * اندپوینت: POST /api/admin/wallets/batch-balances
 * 
 * @param {object} params
 * @param {string[]} params.userIds - آرایه‌ای از شناسه‌های یکتای کاربران (documentId یا id)
 * @param {string} params.jwt - توکن احراز هویت ادمین
 * @returns {Promise<{ success: boolean, balances: Record<string, number>, error?: string, status?: number }>}
 */
export async function getBatchBalancesWithByeMoney({ userIds, jwt }) {
  if (!jwt) {
    return {
      success: false,
      balances: {},
      error: 'نشست کاربری نامعتبر است. لطفاً مجدداً وارد شوید.',
    };
  }

  const cleanUserIds = Array.isArray(userIds)
    ? userIds.map(id => (typeof id === 'string' ? id.trim() : String(id || ''))).filter(Boolean)
    : [];

  if (cleanUserIds.length === 0) {
    return {
      success: true,
      balances: {},
    };
  }

  // طبق اعتبارسنجی سامانه ByeMoney، حداکثر ۵۰۰ شناسه در هر درخواست مجاز است
  const distinctIds = Array.from(new Set(cleanUserIds)).slice(0, 500);
  const endpoint = `${BYEMONEY_API_URL}/api/admin/wallets/batch-balances`;

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${jwt}`,
      },
      body: JSON.stringify({
        userIds: distinctIds,
      }),
      cache: 'no-store',
    });

    if (response.ok) {
      const data = await response.json().catch(() => ({}));
      const rawBalances = data.balances || data.Balances || {};
      const normalizedBalances = {};

      for (const [key, value] of Object.entries(rawBalances)) {
        normalizedBalances[key] = Number(value ?? 0);
      }

      let normalizedGiftBalances = null;
      const rawGiftBalances = data.giftBalances || data.GiftBalances;
      if (rawGiftBalances && typeof rawGiftBalances === 'object') {
        normalizedGiftBalances = {};
        for (const [key, value] of Object.entries(rawGiftBalances)) {
          normalizedGiftBalances[key] = value !== null && value !== undefined && !Number.isNaN(Number(value)) ? Number(value) : null;
        }
      }

      return {
        success: true,
        balances: normalizedBalances,
        giftBalances: normalizedGiftBalances,
      };
    }

    if (response.status === 401 || response.status === 403) {
      return {
        success: false,
        status: response.status,
        balances: {},
        error: response.status === 401
          ? 'نشست کاربری شما منقضی شده است.'
          : 'شما دسترسی لازم برای استعلام دسته‌جمعی موجودی کاربران را ندارید.',
      };
    }

    const errJson = await response.json().catch(() => ({}));
    let errMsg = '';
    if (errJson.error) errMsg = errJson.error;
    else if (errJson.message) errMsg = errJson.message;
    else if (Array.isArray(errJson.errors)) errMsg = errJson.errors.join(' - ');

    return {
      success: false,
      status: response.status,
      balances: {},
      error: errMsg || `خطا در دریافت موجودی دسته‌جمعی کاربران (کد خطا: ${response.status})`,
    };
  } catch (err) {
    console.error('[ByeMoney getBatchBalances Error]:', err);
    return {
      success: false,
      balances: {},
      error: 'خطا در برقراری ارتباط با سامانه مالی.',
    };
  }
}

/**
 * سفارش دستی ادمین روی سبد بای‌مانی (I11-AO): فقط دوره و فصل، پرداخت فوری از کیف ذینفع.
 * اندپوینت: POST /api/admin/carts/orders — فقط از routeهای سروری با JWT نشست سروری صدا زده شود.
 * cartId را فراخواننده می‌سازد و در تلاش مجدد ثابت می‌ماند (یکتایی مالی).
 * خطاها: { code, error } سبد؛ 404/400 شکل عمومی پروژه (title/errors).
 */
export async function createAdminCartOrderWithByeMoney({ cartId, beneficiaryExternalUserId, items, isFree = false, freeReason = null, jwt }) {
  if (!jwt) {
    return { success: false, status: 401, unauthorized: true, error: 'نشست کاربری نامعتبر است. لطفاً مجدداً وارد شوید.' };
  }
  try {
    const response = await fetch(`${BYEMONEY_API_URL}/api/admin/carts/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwt}` },
      body: JSON.stringify({
        cartId,
        beneficiaryExternalUserId,
        items,
        isFree: Boolean(isFree),
        freeReason: isFree ? freeReason : null,
      }),
      cache: 'no-store',
    });

    if (response.status === 200) {
      return { success: true, status: 200, data: await response.json() };
    }

    const body = await response.json().catch(() => ({}));
    const firstError = Array.isArray(body.errors)
      ? body.errors.map((e) => (typeof e === 'string' ? e : e?.message || e?.errorMessage || '')).find(Boolean)
      : '';
    const message = body.error || firstError || body.title || body.message || `خطا در ثبت سفارش دستی (کد ${response.status})`;
    const result = { success: false, status: response.status, error: message, code: body.code || null, lineError: body.lineError || null };
    if (response.status === 409) {
      result.conflict = true;
      result.insufficientBalance = body.code === 'INSUFFICIENT_NOOR_BALANCE';
    }
    if (response.status === 401) result.unauthorized = true;
    if (response.status === 403) result.forbidden = true;
    if (response.status === 404) result.notFound = true;
    if (response.status === 400) result.badRequest = true;
    return result;
  } catch (netErr) {
    console.error('[ByeMoney Admin Cart Order Error]:', netErr);
    return { success: false, status: 502, error: 'خطا در برقراری ارتباط با سامانه ByeMoney.' };
  }
}

/**
 * دریافت فهرست خریدهای دوره کاربر جاری از بای‌مانی
 * اندپوینت: GET /api/purchases?page=1&pageSize=20
 *
 * @param {object} params
 * @param {string} params.jwt - توکن احراز هویت
 * @param {number} [params.page=1]
 * @param {number} [params.pageSize=20]
 * @param {AbortSignal} [params.signal]
 * @returns {Promise<{
 *   success: boolean,
 *   data?: { items: Array<{ purchaseId: string, cartId: string|null, itemTitle: string, finalAmountInNoor: number, purchasedAtUtc: string, financialStatus: string, deliveryStatus: string, externalItemId: string|null, quantity: number, cancelledQuantity: number, physicalDeliveryStatus: string|null }>, page: number, pageSize: number, totalCount: number },
 *   error?: string,
 *   unauthorized?: boolean,
 *   forbidden?: boolean,
 *   networkError?: boolean
 * }>}
 */
export async function getMyCoursePurchases({ jwt, page = 1, pageSize = 20, signal } = {}) {
  if (!jwt) {
    return { success: false, unauthorized: true, error: 'نشست کاربری نامعتبر است.' };
  }
  const url = `${BYEMONEY_API_URL}/api/purchases?page=${encodeURIComponent(page)}&pageSize=${encodeURIComponent(pageSize)}`;
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${jwt}`,
        'Content-Type': 'application/json',
      },
      cache: 'no-store',
      signal,
    });
    if (res.status === 200) {
      const data = await res.json();
      return { success: true, data };
    }
    if (res.status === 401) {
      return { success: false, unauthorized: true, error: 'نشست کاربری منقضی شده است.' };
    }
    if (res.status === 403) {
      return { success: false, forbidden: true, error: 'دسترسی غیرمجاز.' };
    }
    let errorMsg = `خطای دریافت خریدهای کاربر (${res.status})`;
    try {
      const errJson = await res.json();
      errorMsg = errJson.message || errJson.title || errorMsg;
    } catch {}
    return { success: false, error: errorMsg };
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    return { success: false, networkError: true, error: 'خطا در برقراری ارتباط با سامانه مالی.' };
  }
}

/**
 * کمک‌یار شناسه سفارش دوره‌های بای‌مانی (طبق قرارداد I11-T)
 */
export const CourseOrderId = {
  isValid(value) {
    if (!value || typeof value !== 'string') return false;
    const parts = value.split(':');
    if (parts.length !== 2) return false;
    if (!['cart', 'topup', 'purchase'].includes(parts[0])) return false;
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(parts[1]);
  },
  for(source, id) {
    const prefix = source === 'Cart' ? 'cart' : source === 'TopUpCheckout' ? 'topup' : 'purchase';
    return `${prefix}:${String(id).toLowerCase()}`;
  }
};

/**
 * دریافت فهرست پیگیری سفارش‌های کاربر جاری از بای‌مانی
 * اندپوینت: GET /api/me/orders
 *
 * @param {object} params
 * @param {string} params.jwt - توکن احراز هویت
 * @param {number} [params.page=1]
 * @param {number} [params.pageSize=20]
 * @param {string} [params.fromUtc]
 * @param {string} [params.toUtc]
 * @param {string} [params.financialStatus] - Preparing|AwaitingPayment|Processing|Paid|Failed|Expired|RequiresReview
 * @param {string} [params.deliveryStatus] - NotStarted|Pending|PartiallyDelivered|Delivered
 * @param {string} [params.sourceType] - Cart|TopUpCheckout|Purchase
 * @param {AbortSignal} [params.signal]
 * @returns {Promise<{
 *   success: boolean,
 *   data?: {
 *     items: Array<{
 *       orderId: string,
 *       sourceType: string,
 *       cartId: string|null,
 *       createdAtUtc: string,
 *       updatedAtUtc: string,
 *       financialStatus: string,
 *       deliveryStatus: string,
 *       carrierReturnStatus: string,
 *       finalAmountInNoor: number|null,
 *       itemCount: number
 *     }>,
 *     page: number,
 *     pageSize: number,
 *     totalCount: number
 *   },
 *   unauthorized?: boolean,
 *   forbidden?: boolean,
 *   badRequest?: boolean,
 *   error?: string,
 *   networkError?: boolean
 * }>}
 */
export async function getMyCourseOrders({
  jwt,
  page = 1,
  pageSize = 20,
  fromUtc,
  toUtc,
  financialStatus,
  deliveryStatus,
  sourceType,
  signal,
} = {}) {
  if (!jwt) {
    return { success: false, unauthorized: true, error: 'نشست کاربری نامعتبر است.' };
  }
  const params = new URLSearchParams();
  params.set('page', String(page));
  params.set('pageSize', String(pageSize));
  if (fromUtc) params.set('fromUtc', String(fromUtc));
  if (toUtc) params.set('toUtc', String(toUtc));
  if (financialStatus) params.set('financialStatus', String(financialStatus));
  if (deliveryStatus) params.set('deliveryStatus', String(deliveryStatus));
  if (sourceType) params.set('sourceType', String(sourceType));

  const url = `${BYEMONEY_API_URL}/api/me/orders?${params.toString()}`;
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${jwt}`,
        'Content-Type': 'application/json',
      },
      cache: 'no-store',
      signal,
    });
    if (res.status === 200) {
      const data = await res.json();
      return { success: true, data };
    }
    if (res.status === 401) {
      return { success: false, unauthorized: true, error: 'نشست کاربری منقضی شده است.' };
    }
    if (res.status === 403) {
      return { success: false, forbidden: true, error: 'دسترسی غیرمجاز.' };
    }
    if (res.status === 400) {
      return { success: false, badRequest: true, error: 'پارامترهای فیلتر نامعتبر است.' };
    }
    let errorMsg = `خطای دریافت سفارش‌های کاربر (${res.status})`;
    try {
      const errJson = await res.json();
      errorMsg = errJson.message || errJson.title || errorMsg;
    } catch {}
    return { success: false, error: errorMsg };
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    return { success: false, networkError: true, error: 'خطا در برقراری ارتباط با سامانه مالی.' };
  }
}

/**
 * دریافت جزئیات یک سفارش کاربر از بای‌مانی
 * اندپوینت: GET /api/me/orders/{orderId}
 *
 * @param {object} params
 * @param {string} params.jwt - توکن احراز هویت
 * @param {string} params.orderId - شناسه سفارش (cart:UUID, topup:UUID, purchase:UUID)
 * @param {AbortSignal} [params.signal]
 * @returns {Promise<{
 *   success: boolean,
 *   data?: {
 *     orderId: string,
 *     sourceType: string,
 *     cartId: string|null,
 *     createdAtUtc: string,
 *     updatedAtUtc: string,
 *     financialStatus: string,
 *     deliveryStatus: string,
 *     finalAmountInNoor: number|null,
 *     itemCount: number,
 *     cartStatus: string|null,
 *     expiresAtUtc: string|null,
 *     currentTopUpRequestId: string|null,
 *     cartSummary: {
 *       originalTotalInNoor: number,
 *       itemDiscountInNoor: number,
 *       couponDiscountInNoor: number,
 *       shippingAmountInNoor?: number,
 *       finalAmountInNoor: number
 *     }|null,
 *     items: Array<{
 *       externalItemId: string,
 *       itemType?: string,
 *       quantity?: number,
 *       physicalDeliveryStatus?: 'Preparing'|'Shipped'|'Delivered'|null,
 *       title: string|null,
 *       priceInNoor: number|null,
 *       finalAmountInNoor: number|null,
 *       purchaseId: string|null,
 *       transactionId: string|null,
 *       purchasedAtUtc: string|null,
 *       financialStatus: string,
 *       deliveryStatus: string
 *     }>,
 *     topUps: Array<{
 *       topUpRequestId: string,
 *       status: string,
 *       amountNoor: number,
 *       amountRial: number|null,
 *       rialPerNoorSnapshot: number|null,
 *       clientReferenceCode: string,
 *       createdAtUtc: string,
 *       confirmedAtUtc: string|null,
 *       gatewayResultKind: string|null,
 *       reviewReasonCode: string|null
 *     }>
 *   },
 *   notFound?: boolean,
 *   unauthorized?: boolean,
 *   forbidden?: boolean,
 *   error?: string,
 *   networkError?: boolean
 * }>}
 */
export async function getMyCourseOrderDetails({ jwt, orderId, signal } = {}) {
  if (!jwt || !orderId) {
    return { success: false, error: 'شناسه سفارش یا توکن نامعتبر است.' };
  }
  const url = `${BYEMONEY_API_URL}/api/me/orders/${encodeURIComponent(orderId)}`;
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${jwt}`,
        'Content-Type': 'application/json',
      },
      cache: 'no-store',
      signal,
    });
    if (res.status === 200) {
      const data = await res.json();
      return { success: true, data };
    }
    if (res.status === 404) {
      return { success: false, notFound: true, error: 'سفارش پیدا نشد.' };
    }
    if (res.status === 401) {
      return { success: false, unauthorized: true, error: 'نشست کاربری منقضی شده است.' };
    }
    if (res.status === 403) {
      return { success: false, forbidden: true, error: 'دسترسی به این سفارش مجاز نیست.' };
    }
    let errorMsg = `خطای دریافت جزئیات سفارش (${res.status})`;
    try {
      const errJson = await res.json();
      errorMsg = errJson.message || errJson.title || errorMsg;
    } catch {}
    return { success: false, error: errorMsg };
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    return { success: false, networkError: true, error: 'خطا در دریافت جزئیات سفارش از سامانه مالی.' };
  }
}

/**
 * دریافت رسید خرید یک دوره مشخص از بای‌مانی
 * اندپوینت: GET /api/purchases/{purchaseId}
 *
 * @param {object} params
 * @param {string} params.jwt - توکن کاربر
 * @param {string} params.purchaseId - شناسه GUID خرید
 * @param {AbortSignal} [params.signal]
 * @returns {Promise<{
 *   success: boolean,
 *   data?: {
 *     purchaseId: string,
 *     cartId: string|null,
 *     transactionId: string|null,
 *     externalItemId: string,
 *     itemTitle: string,
 *     baseAmountInNoor: number|null,
 *     discountAmountInNoor: number|null,
 *     couponCode: string|null,
 *     finalAmountInNoor: number,
 *     referenceRialPerNoorAtPurchaseTime: number|null,
 *     purchasedAtUtc: string,
 *     financialStatus: string,
 *     deliveryStatus: string,
 *     deliveredAtUtc: string|null,
 *     cartSummary?: {
 *       originalTotalInNoor: number,
 *       itemDiscountInNoor: number,
 *       couponDiscountInNoor: number,
 *       shippingAmountInNoor?: number,
 *       finalAmountInNoor: number
 *     }|null
 *   },
 *   notFound?: boolean,
 *   error?: string
 * }>}
 */
export async function getCoursePurchaseReceipt({ jwt, purchaseId, signal } = {}) {
  return fetchCoursePurchaseReceipt({ jwt, purchaseId, signal, scope: 'me' });
}

/**
 * دریافت رسید خرید مشتری توسط ادمین دارای مجوز Purchases.View.
 * GET /api/admin/purchases/{purchaseId} — همان DTO رسید کاربر.
 * @param {{ jwt: string, purchaseId: string, signal?: AbortSignal }} params
 * @returns {ReturnType<typeof getCoursePurchaseReceipt>}
 */
export async function getAdminCoursePurchaseReceipt({ jwt, purchaseId, signal } = {}) {
  return fetchCoursePurchaseReceipt({ jwt, purchaseId, signal, scope: 'admin' });
}

async function fetchCoursePurchaseReceipt({ jwt, purchaseId, signal, scope }) {
  if (!jwt || !purchaseId) {
    return { success: false, error: 'شناسه خرید یا توکن نامعتبر است.' };
  }
  const url = `${BYEMONEY_API_URL}${scope === 'admin' ? '/api/admin/purchases' : '/api/purchases'}/${encodeURIComponent(purchaseId)}`;
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${jwt}`,
        'Content-Type': 'application/json',
      },
      cache: 'no-store',
      signal,
    });
    if (res.status === 200) {
      const data = await res.json();
      return { success: true, data };
    }
    if (res.status === 404) {
      return { success: false, notFound: true, error: 'خرید پیدا نشد.' };
    }
    if (res.status === 401) {
      return { success: false, unauthorized: true, error: 'نشست کاربری منقضی شده است.' };
    }
    if (res.status === 403) {
      return { success: false, forbidden: true, error: 'دسترسی به رسید خرید مجاز نیست.' };
    }
    let errorMsg = `خطای دریافت رسید (${res.status})`;
    try {
      const errJson = await res.json();
      errorMsg = errJson.message || errJson.title || errorMsg;
    } catch {}
    return { success: false, error: errorMsg };
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    return { success: false, networkError: true, error: 'خطا در دریافت رسید خرید از سامانه مالی.' };
  }
}

/**
 * رسید کل سفارش کاربر (I11-O): GET /api/me/orders/{orderId}/receipt
 * فقط سفارش Paid رسید دارد؛ ناموجود، متعلق به دیگری و پرداخت‌نشده همگی 404 «خرید پیدا نشد.» هستند.
 * مبالغ فقط از پاسخ خوانده می‌شوند و در فرانت محاسبه نمی‌شوند.
 *
 * @param {object} params
 * @param {string} params.jwt
 * @param {string} params.orderId - cart:UUID | topup:UUID | purchase:UUID
 * @param {AbortSignal} [params.signal]
 * @returns {Promise<{
 *   success: boolean,
 *   data?: {
 *     orderId: string, sourceType: string, cartId: string|null, transactionId: string|null,
 *     purchasedAtUtc: string, couponCode: string|null, finalAmountInNoor: number,
 *     financialStatus: string, deliveryStatus: string,
 *     cartSummary: { originalTotalInNoor: number, itemDiscountInNoor: number, couponDiscountInNoor: number, shippingAmountInNoor?: number, finalAmountInNoor: number }|null,
 *     items: Array<{
 *       purchaseId: string, externalItemId: string, title: string, itemType: string, parentExternalId: string|null,
 *       quantity: number, unitPriceInNoor: number, baseAmountInNoor: number, discountAmountInNoor: number,
 *       finalAmountInNoor: number, referenceRialPerNoorAtPurchaseTime: number|null,
 *       deliveryStatus: string, physicalDeliveryStatus: 'Preparing'|'Shipped'|'Delivered'|null,
 *       purchasedAtUtc: string, deliveredAtUtc: string|null
 *     }>
 *   },
 *   badRequest?: boolean, notFound?: boolean, unauthorized?: boolean, forbidden?: boolean,
 *   error?: string, networkError?: boolean
 * }>}
 */
export async function getMyCourseOrderReceipt({ jwt, orderId, signal } = {}) {
  return fetchCourseOrderReceipt({ jwt, orderId, signal, scope: 'me' });
}

/**
 * رسید کل سفارش برای ادمین دارای Purchases.View: GET /api/admin/orders/{orderId}/receipt
 * همان DTO رسید کاربر؛ بدون مجوز 403.
 * @param {{ jwt: string, orderId: string, signal?: AbortSignal }} params
 * @returns {ReturnType<typeof getMyCourseOrderReceipt>}
 */
export async function getAdminCourseOrderReceipt({ jwt, orderId, signal } = {}) {
  return fetchCourseOrderReceipt({ jwt, orderId, signal, scope: 'admin' });
}

/**
 * فهرست پیگیری سفارش‌های همهٔ کاربران برای ادمین دارای Purchases.View (I11-T)
 * GET /api/admin/orders — هر ردیف یک سفارش (سبد/شارژ/خرید) با هر وضعیت مالی.
 * financialStatus فقط یک مقدار می‌پذیرد؛ بدون مجوز 403.
 * @param {{ jwt: string, page?: number, pageSize?: number, financialStatus?: string, deliveryStatus?: string,
 *   sourceType?: string, buyerExternalUserId?: string, orderSearch?: string, fromUtc?: string, toUtc?: string, signal?: AbortSignal }} params
 * @returns {Promise<{ success: boolean, data?: { items: Array<{
 *   orderId: string, sourceType: string, cartId: string|null, createdAtUtc: string, updatedAtUtc: string,
 *   financialStatus: string, deliveryStatus: string, finalAmountInNoor: number|null, itemCount: number,
 *   topUpAttemptCount: number, buyerExternalUserId: string, buyerDisplayName: string|null }>,
 *   page: number, pageSize: number, totalCount: number },
 *   unauthorized?: boolean, forbidden?: boolean, badRequest?: boolean, error?: string, networkError?: boolean }>}
 */
export async function getAdminCourseOrders({
  jwt,
  page = 1,
  pageSize = 20,
  financialStatus,
  deliveryStatus,
  sourceType,
  buyerExternalUserId,
  orderSearch,
  search,
  fromUtc,
  toUtc,
  awaitingShipment,
  needsCarrierAction,
  inTransit,
  shippingOriginId,
  signal,
} = {}) {
  if (!jwt) {
    return { success: false, unauthorized: true, error: 'توکن نامعتبر است.' };
  }
  const params = new URLSearchParams();
  params.set('page', String(page));
  params.set('pageSize', String(pageSize));
  if (financialStatus) params.set('financialStatus', String(financialStatus));
  if (deliveryStatus) params.set('deliveryStatus', String(deliveryStatus));
  if (sourceType) params.set('sourceType', String(sourceType));
  if (buyerExternalUserId) params.set('buyerExternalUserId', String(buyerExternalUserId));
  if (orderSearch) params.set('orderSearch', String(orderSearch));
  if (search) params.set('search', String(search));
  if (shippingOriginId) params.set('shippingOriginId', String(shippingOriginId));
  if (fromUtc) params.set('fromUtc', String(fromUtc));
  if (toUtc) params.set('toUtc', String(toUtc));
  if (awaitingShipment) params.set('awaitingShipment', 'true');
  if (needsCarrierAction) params.set('needsCarrierAction', 'true');
  if (inTransit) params.set('inTransit', 'true');
  return fetchAdminCourseOrdersEndpoint(
    `${BYEMONEY_API_URL}/api/admin/orders?${params.toString()}`,
    jwt,
    signal,
    'خطای دریافت فهرست سفارش‌های ادمین',
  );
}

/**
 * شمارندهٔ تب‌های فهرست سفارش‌های ادمین: GET /api/admin/orders/counts
 */
export async function getAdminCourseOrderCounts({
  jwt,
  sourceType,
  buyerExternalUserId,
  orderSearch,
  search,
  shippingOriginId,
  fromUtc,
  toUtc,
  signal,
} = {}) {
  if (!jwt) {
    return { success: false, unauthorized: true, error: 'توکن نامعتبر است.' };
  }
  const params = new URLSearchParams();
  if (sourceType) params.set('sourceType', String(sourceType));
  if (buyerExternalUserId) params.set('buyerExternalUserId', String(buyerExternalUserId));
  if (orderSearch) params.set('orderSearch', String(orderSearch));
  if (search) params.set('search', String(search));
  if (shippingOriginId) params.set('shippingOriginId', String(shippingOriginId));
  if (fromUtc) params.set('fromUtc', String(fromUtc));
  if (toUtc) params.set('toUtc', String(toUtc));
  const qs = params.toString();
  return fetchAdminCourseOrdersEndpoint(
    `${BYEMONEY_API_URL}/api/admin/orders/counts${qs ? `?${qs}` : ''}`,
    jwt,
    signal,
    'خطای دریافت شمارندهٔ سفارش‌های ادمین',
  );
}

/**
 * جزئیات یک سفارش برای ادمین دارای Purchases.View: GET /api/admin/orders/{orderId}
 * پاسخ { buyerExternalUserId, buyerDisplayName, order }؛ order همان DTO جزئیات /api/me/orders/{orderId}
 * (items[]، topUps[] و cartSummary) است و برای سفارش پرداخت‌نشده هم کار می‌کند.
 * @param {{ jwt: string, orderId: string, signal?: AbortSignal }} params
 */
export async function getAdminCourseOrderDetails({ jwt, orderId, signal } = {}) {
  if (!jwt || !orderId) {
    return { success: false, error: 'شناسه سفارش یا توکن نامعتبر است.' };
  }
  return fetchAdminCourseOrdersEndpoint(
    `${BYEMONEY_API_URL}/api/admin/orders/${encodeURIComponent(orderId)}`,
    jwt,
    signal,
    'خطای دریافت جزئیات سفارش',
  );
}

async function fetchAdminCourseOrdersEndpoint(url, jwt, signal, errorPrefix) {
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${jwt}`,
        'Content-Type': 'application/json',
      },
      cache: 'no-store',
      signal,
    });
    if (res.status === 200) {
      const data = await res.json();
      return { success: true, data };
    }
    if (res.status === 400) {
      return { success: false, badRequest: true, error: 'شناسه یا پارامترهای فیلتر نامعتبر است.' };
    }
    if (res.status === 404) {
      return { success: false, notFound: true, error: 'سفارش پیدا نشد.' };
    }
    if (res.status === 401) {
      return { success: false, unauthorized: true, error: 'نشست ادمین منقضی شده است.' };
    }
    if (res.status === 403) {
      return { success: false, forbidden: true, error: 'ادمین به سفارش‌های سامانه مالی دسترسی ندارد (فاقد مجوز Purchases.View).' };
    }
    let errorMsg = `${errorPrefix} (${res.status})`;
    try {
      const errJson = await res.json();
      errorMsg = errJson.message || errJson.title || errorMsg;
    } catch {}
    return { success: false, error: errorMsg };
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    return { success: false, networkError: true, error: 'خطا در ارتباط با سامانه مالی در بخش ادمین.' };
  }
}

async function fetchCourseOrderReceipt({ jwt, orderId, signal, scope }) {
  if (!jwt || !orderId) {
    return { success: false, error: 'شناسه سفارش یا توکن نامعتبر است.' };
  }
  const url = `${BYEMONEY_API_URL}/api/${scope}/orders/${encodeURIComponent(orderId)}/receipt`;
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${jwt}`,
        'Content-Type': 'application/json',
      },
      cache: 'no-store',
      signal,
    });
    if (res.status === 200) {
      const data = await res.json();
      return { success: true, data };
    }
    if (res.status === 400) {
      return { success: false, badRequest: true, error: 'شناسه سفارش نامعتبر است.' };
    }
    if (res.status === 404) {
      return { success: false, notFound: true, error: 'خرید پیدا نشد.' };
    }
    if (res.status === 401) {
      return { success: false, unauthorized: true, error: 'نشست کاربری منقضی شده است.' };
    }
    if (res.status === 403) {
      return {
        success: false,
        forbidden: true,
        error: scope === 'admin'
          ? 'دسترسی به رسید سفارش نیازمند مجوز Purchases.View است.'
          : 'دسترسی به رسید سفارش مجاز نیست.',
      };
    }
    let errorMsg = `خطای دریافت رسید سفارش (${res.status})`;
    try {
      const errJson = await res.json();
      errorMsg = errJson.message || errJson.title || errorMsg;
    } catch {}
    return { success: false, error: errorMsg };
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    return { success: false, networkError: true, error: 'خطا در دریافت رسید سفارش از سامانه مالی.' };
  }
}

/** پیام دامنه را از قالب MiddlewareErrorResponse ({ title, status, errors[] }) بیرون می‌کشد. */
function extractDomainErrorMessage(errJson, fallback) {
  if (!errJson || typeof errJson !== 'object') return fallback;
  const errors = Array.isArray(errJson.errors) ? errJson.errors : [];
  for (const e of errors) {
    if (typeof e === 'string' && e.trim()) return e;
    if (e && typeof e === 'object') {
      const msg = e.message || e.errorMessage || e.error;
      if (typeof msg === 'string' && msg.trim()) return msg;
    }
  }
  return errJson.message || errJson.title || fallback;
}

/**
 * تأیید دریافت کالا توسط خریدار برای همهٔ اقلام «ارسال‌شده» همان سفارش (SHIP-TRACKING).
 * POST /api/me/orders/{orderId}/confirm-delivery
 * فقط سفارش خود خریدار؛ تکرار بی‌اثر است و تعداد تأییدشده را برمی‌گرداند.
 *
 * @param {object} params
 * @param {string} params.jwt
 * @param {string} params.orderId - شناسهٔ سفارش با قالب I11-T (cart:... یا purchase:...)
 * @returns {Promise<{ success: boolean, data?: { orderId: string, confirmedCount: number, purchaseIds: string[] },
 *   badRequest?: boolean, notFound?: boolean, unauthorized?: boolean, conflict?: boolean, error?: string, networkError?: boolean }>}
 */
export async function confirmMyCourseOrderDelivery({ jwt, orderId, signal } = {}) {
  if (!jwt) {
    return { success: false, unauthorized: true, error: 'نشست کاربری نامعتبر است.' };
  }
  if (!CourseOrderId.isValid(orderId)) {
    return { success: false, badRequest: true, error: 'شناسهٔ سفارش نامعتبر است.' };
  }
  try {
    const res = await fetch(
      `${BYEMONEY_API_URL}/api/me/orders/${encodeURIComponent(orderId)}/confirm-delivery`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${jwt}` },
        cache: 'no-store',
        signal,
      }
    );
    if (res.status === 200) {
      return { success: true, data: await res.json() };
    }
    if (res.status === 401) {
      return { success: false, unauthorized: true, error: 'نشست کاربری منقضی شده است.' };
    }
    if (res.status === 404) {
      return { success: false, notFound: true, error: 'سفارش یافت نشد.' };
    }
    let errJson = null;
    try {
      errJson = await res.json();
    } catch {}
    if (res.status === 400) {
      return { success: false, badRequest: true, error: extractDomainErrorMessage(errJson, 'درخواست نامعتبر است.') };
    }
    if (res.status === 409) {
      return {
        success: false,
        conflict: true,
        error: extractDomainErrorMessage(errJson, 'تأیید دریافت برای این مرسوله امکان‌پذیر نیست.'),
      };
    }
    return { success: false, error: extractDomainErrorMessage(errJson, 'ثبت تأیید دریافت کالا ناموفق بود.') };
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    return { success: false, networkError: true, error: 'خطا در برقراری ارتباط با سامانه مالی.' };
  }
}

/**
 * ثبت وضعیت ارسال کالای فیزیکی در بای‌مانی (فقط ادمین دارای Courses.Manage).
 * PUT /api/admin/physical-purchases/{purchaseId}/delivery-status
 * فقط رو به جلو: Preparing→Shipped→Delivered؛ تکرار همان وضعیت 200 بی‌اثر است.
 * این تابع باید فقط از route سروری Next.js صدا زده شود (توکن به مرورگر نرسد).
 *
 * @param {object} params
 * @param {string} params.jwt
 * @param {string} params.purchaseId - items[].purchaseId قلم کالا
 * @param {'Shipped'|'Delivered'} params.status - حساس به حروف؛ Preparing پذیرفته نمی‌شود
 * @param {string} [params.trackingCode] - کد رهگیری پستی مرسوله
 * @param {string} [params.trackingProvider] - منبع ثبت کد رهگیری (از فهرست منابع مجاز)
 * @param {string} [params.providerParcelId] - شناسهٔ ارجاع مرسوله نزد همان منبع (متن)
 * @returns {Promise<{
 *   success: boolean,
 *   data?: { purchaseId: string, deliveryStatus: string, shippedAtUtc: string|null, deliveredAtUtc: string|null },
 *   badRequest?: boolean, notFound?: boolean, unauthorized?: boolean, forbidden?: boolean, conflict?: boolean,
 *   error?: string, networkError?: boolean
 * }>}
 */
export async function updatePhysicalPurchaseDeliveryStatus({
  jwt, purchaseId, status, trackingCode, trackingProvider, providerParcelId, signal
} = {}) {
  if (!jwt) {
    return { success: false, unauthorized: true, error: 'نشست ادمین نامعتبر است.' };
  }
  if (!purchaseId || !['Shipped', 'Delivered'].includes(status)) {
    return { success: false, badRequest: true, error: 'شناسه خرید یا وضعیت نامعتبر است.' };
  }
  const url = `${BYEMONEY_API_URL}/api/admin/physical-purchases/${encodeURIComponent(purchaseId)}/delivery-status`;
  const providerReference = providerParcelId ? String(providerParcelId).trim() : '';
  try {
    const res = await fetch(url, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${jwt}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        status,
        ...(trackingCode ? { trackingCode } : {}),
        ...(trackingProvider ? { trackingProvider } : {}),
        ...(providerReference ? { providerParcelId: providerReference } : {}),
      }),
      cache: 'no-store',
      signal,
    });
    if (res.status === 200) {
      const data = await res.json();
      return { success: true, data };
    }
    if (res.status === 401) {
      return { success: false, unauthorized: true, error: 'نشست ادمین منقضی شده است.' };
    }
    if (res.status === 403) {
      return { success: false, forbidden: true, error: 'ادمین مجوز مدیریت دوره‌ها و کالاها (Courses.Manage) را ندارد.' };
    }
    let errJson = null;
    try {
      errJson = await res.json();
    } catch {}
    if (res.status === 404) {
      return { success: false, notFound: true, error: extractDomainErrorMessage(errJson, 'خرید کالای فیزیکی یافت نشد.') };
    }
    if (res.status === 400) {
      return { success: false, badRequest: true, error: extractDomainErrorMessage(errJson, 'تغییر وضعیت ارسال مجاز نیست.') };
    }
    if (res.status === 409) {
      return { success: false, conflict: true, error: extractDomainErrorMessage(errJson, 'تغییر وضعیت ارسال با وضعیت فعلی سفارش تعارض دارد.') };
    }
    return { success: false, error: extractDomainErrorMessage(errJson, `خطای ثبت وضعیت ارسال (${res.status})`) };
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    return { success: false, networkError: true, error: 'خطا در برقراری ارتباط با سامانه مالی.' };
  }
}

/**
 * ساخت مرسوله نزد واسط پستی در سطح سبد خرید (SHIP-CART-LEVEL).
 * POST /api/admin/carts/{cartId}/shipments
 * فقط از route سروری Next.js صدا زده شود.
 *
 * @param {object} params
 * @param {string} params.jwt
 * @param {string} params.cartId
 * @param {string} [params.provider] - مثلاً PostEx؛ خالی = پیش‌فرض سرور
 * @param {number|null} [params.boxTypeId] - ۱ تا ۱۲ یا خالی
 */
export async function createCartPhysicalShipment({ jwt, cartId, provider = 'PostEx', boxTypeId = null, signal } = {}) {
  if (!jwt) {
    return { success: false, unauthorized: true, error: 'نشست ادمین نامعتبر است.' };
  }
  if (!cartId) {
    return { success: false, badRequest: true, error: 'شناسه سبد نامعتبر است.' };
  }
  const url = `${BYEMONEY_API_URL}/api/admin/carts/${encodeURIComponent(cartId)}/shipments`;
  const body = {
    provider,
    ...(boxTypeId != null ? { boxTypeId: Number(boxTypeId) } : {}),
  };
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${jwt}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      cache: 'no-store',
      signal,
    });
    let json = null;
    try {
      json = await res.json();
    } catch {}
    if (res.ok) {
      return { success: true, status: res.status, data: json };
    }
    return {
      success: false,
      status: res.status,
      payload: json,
      error: extractDomainErrorMessage(json, `خطای ساخت مرسوله (${res.status})`),
    };
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    return { success: false, status: 502, networkError: true, error: 'خطا در برقراری ارتباط با سامانه مالی.' };
  }
}

/** @deprecated به جای ساخت مرسوله برای تک‌قلم، از createCartPhysicalShipment در سطح سبد استفاده کنید. */
export async function createPhysicalShipment(params = {}) {
  if (params.cartId) {
    return createCartPhysicalShipment(params);
  }
  return { success: false, badRequest: true, error: 'ساخت مرسوله فقط در سطح سبد خرید مجاز است.' };
}

/**
 * عملیات‌های لغو کالای فیزیکی که برگشت موجودی‌شان در استرپی هنوز تأیید نشده (BND-05).
 * اندپوینت: GET /api/admin/physical-purchases/pending-restocks (مجوز Noor.Inject)
 * `abandoned=true` یعنی خطای دائمی و رسیدن به سقف تلاش؛ سرویس پس‌زمینه دیگر تلاش نمی‌کند.
 *
 * @returns {Promise<{ success: boolean, data?: Array<{
 *   operationId: string, cartId: string, attempts: number, maxAttempts: number,
 *   abandoned: boolean, lastErrorCode: string|null, createdAtUtc: string,
 *   lastAttemptAtUtc: string|null, items: Array<{ purchaseId: string, quantity: number }>
 * }>, forbidden?: boolean, error?: string }>}
 */
export async function getPendingPhysicalRestocks({ jwt, signal } = {}) {
  if (!jwt) {
    return { success: false, unauthorized: true, error: 'نشست ادمین نامعتبر است.' };
  }
  try {
    const res = await fetch(`${BYEMONEY_API_URL}/api/admin/physical-purchases/pending-restocks`, {
      headers: { Authorization: `Bearer ${jwt}` },
      cache: 'no-store',
      signal,
    });
    if (res.status === 200) {
      return { success: true, data: await res.json() };
    }
    if (res.status === 401) {
      return { success: false, unauthorized: true, error: 'نشست ادمین منقضی شده است.' };
    }
    if (res.status === 403) {
      return { success: false, forbidden: true, error: 'ادمین مجوز Noor.Inject را ندارد.' };
    }
    return { success: false, error: `خطای دریافت برگشت‌های موجودی (${res.status})` };
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    return { success: false, networkError: true, error: 'خطا در برقراری ارتباط با سامانه مالی.' };
  }
}

/**
 * دریافت فهرست خریدهای بای‌مانی در پنل ادمین
 * اندپوینت: GET /api/admin/purchases
 *
 * @param {object} params
 * @param {string} params.jwt - توکن ادمین
 * @param {number} [params.page=1]
 * @param {number} [params.pageSize=20]
 * @param {string} [params.buyerExternalUserId]
 * @param {string} [params.fromUtc]
 * @param {string} [params.toUtc]
 * @param {string} [params.financialStatus] - فقط "Paid"
 * @param {string} [params.deliveryStatus] - "Pending" یا "Delivered"
 * @param {AbortSignal} [params.signal]
 * @returns {Promise<{
 *   success: boolean,
 *   data?: {
 *     items: Array<{
 *       purchaseId: string,
 *       cartId: string|null,
 *       itemTitle: string,
 *       finalAmountInNoor: number,
 *       purchasedAtUtc: string,
 *       financialStatus: string,
 *       deliveryStatus: string,
 *       buyerExternalUserId: string,
 *       buyerDisplayName: string|null
 *     }>,
 *     page: number,
 *     pageSize: number,
 *     totalCount: number
 *   },
 *   forbidden?: boolean,
 *   unauthorized?: boolean,
 *   error?: string
 * }>}
 */
export async function getAdminCoursePurchases({
  jwt,
  page = 1,
  pageSize = 20,
  buyerExternalUserId,
  fromUtc,
  toUtc,
  financialStatus,
  deliveryStatus,
  signal,
} = {}) {
  if (!jwt) {
    return { success: false, unauthorized: true, error: 'توکن نامعتبر است.' };
  }
  const params = new URLSearchParams();
  params.set('page', String(page));
  params.set('pageSize', String(pageSize));
  if (buyerExternalUserId) params.set('buyerExternalUserId', String(buyerExternalUserId));
  if (fromUtc) params.set('fromUtc', String(fromUtc));
  if (toUtc) params.set('toUtc', String(toUtc));
  if (financialStatus) params.set('financialStatus', String(financialStatus));
  if (deliveryStatus) params.set('deliveryStatus', String(deliveryStatus));

  const url = `${BYEMONEY_API_URL}/api/admin/purchases?${params.toString()}`;
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${jwt}`,
        'Content-Type': 'application/json',
      },
      cache: 'no-store',
      signal,
    });
    if (res.status === 200) {
      const data = await res.json();
      return { success: true, data };
    }
    if (res.status === 403) {
      return { success: false, forbidden: true, error: 'ادمین به بخش خریدهای سامانه مالی دسترسی ندارد (فاقد مجوز Purchases.View).' };
    }
    if (res.status === 401) {
      return { success: false, unauthorized: true, error: 'نشست ادمین منقضی شده است.' };
    }
    let errorMsg = `خطای دریافت خریدهای ادمین (${res.status})`;
    try {
      const errJson = await res.json();
      errorMsg = errJson.message || errJson.title || errorMsg;
    } catch {}
    return { success: false, error: errorMsg };
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    return { success: false, networkError: true, error: 'خطا در ارتباط با سامانه مالی در بخش ادمین.' };
  }
}


/**
 * ارسال هدیه نور به یک یا چند کاربر توسط ادمین در سامانه ByeMoney
 * اندپوینت: POST /api/admin/noor-gifts
 *
 * @param {object} params
 * @param {string[]} params.externalUserIds - آرایه‌ای از شناسه یکتای کاربران (فقط documentId مجاز است)
 * @param {number|string} params.amountNoor - مقدار نور برای هر کاربر (عدد صحیح مثبت)
 * @param {string} params.reason - علت هدیه (اجباری)
 * @param {string} [params.idempotencyKey] - کلید یکتای جلوگیری از ثبت تکراری
 * @param {string} params.jwt - توکن احراز هویت ادمین
 * @returns {Promise<{ success: boolean, status: number, data?: object, invalidUsers?: Array<{externalUserId: string, reason: string}>, error?: string, forbidden?: boolean, unauthorized?: boolean, conflict?: boolean }>}
 */
export async function sendNoorGiftWithByeMoney({
  externalUserIds,
  amountNoor,
  reason,
  idempotencyKey,
  jwt,
}) {
  if (!jwt) {
    return {
      success: false,
      status: 401,
      unauthorized: true,
      error: 'نشست کاربری نامعتبر است. لطفاً مجدداً وارد شوید.',
    };
  }

  if (!Array.isArray(externalUserIds) || externalUserIds.length === 0) {
    return {
      success: false,
      status: 400,
      error: 'حداقل یک کاربر باید برای دریافت هدیه انتخاب شود.',
    };
  }

  // اعتبارسنجی شناسه کاربران: فقط documentId معتبر
  const cleanUserIds = externalUserIds
    .map(id => (typeof id === 'string' ? id.trim() : String(id || '').trim()))
    .filter(Boolean);

  if (cleanUserIds.length === 0) {
    return {
      success: false,
      status: 400,
      error: 'شناسه کاربران نامعتبر است. کاربر باید دارای شناسه معتبر documentId باشد.',
    };
  }

  // سقف حداکثر ۱۰۰ کاربر طبق قرارداد
  if (cleanUserIds.length > 100) {
    return {
      success: false,
      status: 400,
      error: 'حداکثر ۱۰۰ کاربر در هر درخواست مجاز است.',
    };
  }

  // تبدیل ارقام فارسی و عربی به لاتین و اعتبارسنجی عدد صحیح مثبت
  let rawAmountStr = String(amountNoor ?? '')
    .trim()
    .replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
    .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
    .replace(/,/g, '');

  const numericAmount = Number(rawAmountStr);
  if (!rawAmountStr || !Number.isInteger(numericAmount) || numericAmount <= 0) {
    return {
      success: false,
      status: 400,
      error: 'مقدار نور باید یک عدد صحیح مثبت باشد.',
    };
  }

  // بررسی علت اجباری
  const cleanReason = typeof reason === 'string' ? reason.trim() : '';
  if (!cleanReason) {
    return {
      success: false,
      status: 400,
      error: 'علت ثبت هدیه اجباری است.',
    };
  }

  const key =
    (typeof idempotencyKey === 'string' && idempotencyKey.trim()) ||
    (typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `idemp-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`);

  const endpoint = `${BYEMONEY_API_URL}/api/admin/noor-gifts`;

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${jwt}`,
        'Idempotency-Key': key,
      },
      body: JSON.stringify({
        externalUserIds: cleanUserIds,
        amountNoor: numericAmount,
        reason: cleanReason,
      }),
      cache: 'no-store',
    });

    if (response.ok) {
      const data = await response.json().catch(() => ({}));
      return {
        success: true,
        status: response.status,
        data,
      };
    }

    if (response.status === 401) {
      return {
        success: false,
        status: 401,
        unauthorized: true,
        error: 'نشست کاربری شما منقضی شده است.',
      };
    }

    if (response.status === 403) {
      return {
        success: false,
        status: 403,
        forbidden: true,
        error: 'شما دسترسی لازم برای ثبت هدیه نور (Noor.Gift) را ندارید.',
      };
    }

    if (response.status === 409) {
      return {
        success: false,
        status: 409,
        conflict: true,
        error: 'درخواستی با همین کلید ولی محتوای متفاوت ثبت شده است؛ لطفاً فرم را دوباره باز کنید.',
      };
    }

    const errJson = await response.json().catch(() => ({}));

    if (response.status === 400) {
      const invalidUsers = errJson.invalidUsers || errJson.InvalidUsers || [];
      return {
        success: false,
        status: 400,
        invalidUsers: Array.isArray(invalidUsers) ? invalidUsers : [],
        error: errJson.error || errJson.message || 'اطلاعات ارسالی نامعتبر است. هیچ هدیه‌ای ثبت نشد.',
      };
    }

    return {
      success: false,
      status: response.status,
      error: errJson.error || errJson.message || `خطا در ثبت هدیه نور (کد خطا: ${response.status})`,
    };
  } catch (err) {
    console.error('[ByeMoney sendNoorGift Error]:', err);
    return {
      success: false,
      status: 0,
      error: 'خطا در برقراری ارتباط با سامانه مالی. لطفاً اتصال اینترنت خود را بررسی کنید.',
    };
  }
}

/**
 * فراخوانی مسیرهای لغو کالای فیزیکی (I09-PC). فقط از routeهای سروری Next.js صدا زده شود.
 * خطا با `code` ساختاریافتهٔ بای‌مانی برگردانده می‌شود تا لایهٔ بالاتر روی متن تطبیق ندهد.
 */
async function callPhysicalCancel({ jwt, path, method, body, signal }) {
  if (!jwt) return { success: false, status: 401, error: 'نشست نامعتبر است.' };
  try {
    const res = await fetch(`${BYEMONEY_API_URL}${path}`, {
      method,
      headers: { Authorization: `Bearer ${jwt}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
      signal,
    });
    if (res.ok) return { success: true, data: await res.json() };
    let errJson = null;
    try { errJson = await res.json(); } catch {}
    return {
      success: false,
      status: res.status,
      code: typeof errJson?.code === 'string' ? errJson.code : undefined,
      error: typeof errJson?.error === 'string' ? errJson.error : undefined,
    };
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    return { success: false, status: 502, networkError: true, error: 'خطا در برقراری ارتباط با سامانه مالی.' };
  }
}

export const getMyPhysicalCancelPreview = ({ jwt, cartId, signal }) =>
  callPhysicalCancel({ jwt, method: 'GET', path: `/api/me/physical-orders/${encodeURIComponent(cartId)}/cancellation-preview`, signal });

export const cancelMyPhysicalOrder = ({ jwt, cartId, operationId, reason, signal }) =>
  callPhysicalCancel({ jwt, method: 'POST', path: `/api/me/physical-orders/${encodeURIComponent(cartId)}/cancel`, body: { operationId, reason }, signal });

export const getAdminPhysicalCancelPreview = ({ jwt, purchaseId, quantity, signal }) =>
  callPhysicalCancel({ jwt, method: 'GET', path: `/api/admin/physical-purchases/${encodeURIComponent(purchaseId)}/cancellation-preview?quantity=${encodeURIComponent(quantity)}`, signal });

export const cancelAdminPhysicalPurchase = ({ jwt, purchaseId, operationId, quantity, reason, signal }) =>
  callPhysicalCancel({ jwt, method: 'POST', path: `/api/admin/physical-purchases/${encodeURIComponent(purchaseId)}/cancel`, body: { operationId, quantity, reason }, signal });

/** برگشت دستی نور قلم بسته‌شده بدون تسویه. فقط از route سروری Next صدا زده شود. */
export const refundAdminClosedParcel = ({ jwt, purchaseId, operationId, reason, signal }) =>
  callPhysicalCancel({
    jwt,
    method: 'POST',
    path: `/api/admin/physical-purchases/${encodeURIComponent(purchaseId)}/closed-parcel-refund`,
    body: { operationId, reason },
    signal,
  });

/** تلاش فوری ادمین برای برگشت موجودی عملیات رهاشده (BND-05). */
export const retryAdminPhysicalRestock = ({ jwt, operationId, signal }) =>
  callPhysicalCancel({ jwt, method: 'POST', path: `/api/admin/physical-purchases/restocks/${encodeURIComponent(operationId)}/retry`, signal });

/** بستن دستی برگشت موجودی پس از اصلاح موجودی کالا توسط ادمین (BND-05). */
export const resolveAdminPhysicalRestock = ({ jwt, operationId, signal }) =>
  callPhysicalCancel({ jwt, method: 'POST', path: `/api/admin/physical-purchases/restocks/${encodeURIComponent(operationId)}/resolve`, signal });

// ─── تسویهٔ سفارش‌های بای‌مانی (I11-S) ──────────────────────────────────────
// فقط از route سروری Next صدا زده شود (BND-07). تسویه برچسب گزارشی است و نوری جابه‌جا نمی‌کند.
// خواندن با Purchases.View و بستن با Purchases.Settle؛ خطاهای بستن 409 با { code, error } فارسی.

const SETTLEMENTS_PATH = '/api/admin/order-settlements';

async function callCourseOrderSettlements({ jwt, method = 'GET', path = '', body, signal }) {
  if (!jwt) {
    return { success: false, status: 401, error: 'نشست ادمین نامعتبر است.' };
  }
  try {
    const res = await fetch(`${BYEMONEY_API_URL}${SETTLEMENTS_PATH}${path}`, {
      method,
      headers: { Authorization: `Bearer ${jwt}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
      signal,
    });
    if (res.status === 200 || res.status === 201) {
      return { success: true, status: res.status, data: await res.json() };
    }
    let errJson = null;
    try { errJson = await res.json(); } catch {}
    const code = typeof errJson?.code === 'string' ? errJson.code : undefined;
    if (res.status === 401) return { success: false, status: 401, error: 'نشست ادمین منقضی شده است.' };
    if (res.status === 403) {
      return {
        success: false,
        status: 403,
        error: method === 'POST'
          ? 'مجوز بستن دورهٔ تسویه (Purchases.Settle) را ندارید.'
          : 'مجوز مشاهدهٔ تسویهٔ سفارش‌ها (Purchases.View) را ندارید.',
      };
    }
    if (res.status === 404) return { success: false, status: 404, error: 'دورهٔ تسویه پیدا نشد.' };
    if (res.status === 409) {
      const error = typeof errJson?.error === 'string' && errJson.error.trim()
        ? errJson.error
        : 'وضعیت سفارش‌ها تغییر کرده است؛ پیش‌نمایش را دوباره ببینید.';
      return { success: false, status: 409, code, error };
    }
    if (res.status === 400) {
      return { success: false, status: 400, code, error: extractDomainErrorMessage(errJson, 'اطلاعات واردشده معتبر نیست.') };
    }
    return { success: false, status: 502, error: `خطای سرویس تسویه (${res.status})` };
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    return { success: false, status: 502, networkError: true, error: 'خطا در برقراری ارتباط با سامانه مالی.' };
  }
}

const pageQuery = (page, pageSize) => `page=${encodeURIComponent(page)}&pageSize=${encodeURIComponent(pageSize)}`;

/** پیش‌نمایش دورهٔ جاری؛ تعداد، سه جمع و previewToken روی کل فهرست (نه فقط این صفحه). */
export const getCourseOrderSettlementPreview = ({ jwt, page = 1, pageSize = 20, signal } = {}) =>
  callCourseOrderSettlements({ jwt, path: `/preview?${pageQuery(page, pageSize)}`, signal });

/** بستن دوره؛ previewToken عیناً همان مقدار آخرین پیش‌نمایش است و تفسیر نمی‌شود. */
export const closeCourseOrderSettlementPeriod = ({ jwt, title, note, previewToken, signal } = {}) =>
  callCourseOrderSettlements({
    jwt,
    method: 'POST',
    body: { title: title || null, note: note || null, previewToken },
    signal,
  });

/** فهرست دوره‌های بسته‌شده، جدیدترین اول. */
export const getCourseOrderSettlementPeriods = ({ jwt, page = 1, pageSize = 20, signal } = {}) =>
  callCourseOrderSettlements({ jwt, path: `?${pageQuery(page, pageSize)}`, signal });

/** سفارش‌های یک دورهٔ بسته‌شده؛ دورهٔ ناموجود 404. */
export const getCourseOrderSettlementPeriodOrders = ({ jwt, periodId, page = 1, pageSize = 20, signal } = {}) =>
  callCourseOrderSettlements({ jwt, path: `/${encodeURIComponent(periodId)}/orders?${pageQuery(page, pageSize)}`, signal });

/**
 * گردش کیف نور کاربر جاری از Ledger بای‌مانی (جدیدترین اول)
 * اندپوینت: GET /api/wallet/transactions?page=&pageSize=  (قرارداد I04-W)
 *
 * @param {object} params
 * @param {string} params.jwt - توکن احراز هویت
 * @param {number} [params.page=1]
 * @param {number} [params.pageSize=20] - بین ۱ تا ۱۰۰
 * @returns {Promise<{
 *   success: boolean,
 *   items: Array<{ transactionId: string, type: string, amountNoor: number, giftAmountNoor: number, createdAtUtc: string, orderId: string|null, topUpId: string|null, paymentMethod?: string|null }>,
 *   page: number, pageSize: number, totalCount: number,
 *   error?: string, unauthorized?: boolean
 * }>}
 */
export async function getWalletTransactionsWithByeMoney({ jwt, page = 1, pageSize = 20 }) {
  const empty = { items: [], page, pageSize, totalCount: 0 };

  if (!jwt) {
    return {
      success: false,
      unauthorized: true,
      ...empty,
      error: 'نشست کاربری نامعتبر است. لطفاً مجدداً وارد شوید.',
    };
  }

  const query = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
  const endpoint = `${BYEMONEY_API_URL}/api/wallet/transactions?${query}`;

  try {
    const response = await fetch(endpoint, {
      method: 'GET',
      headers: { Authorization: `Bearer ${jwt}` },
      cache: 'no-store',
    });

    if (response.status === 401) {
      return { success: false, unauthorized: true, ...empty, error: 'نشست کاربری منقضی شده است.' };
    }

    if (response.ok) {
      const data = await response.json();
      return {
        success: true,
        items: Array.isArray(data.items) ? data.items : [],
        page: Number(data.page ?? page),
        pageSize: Number(data.pageSize ?? pageSize),
        totalCount: Number(data.totalCount ?? 0),
      };
    }

    const errJson = await response.json().catch(() => ({}));
    return {
      success: false,
      ...empty,
      error: errJson.message || errJson.error || `خطا در دریافت گردش کیف نور (کد ${response.status})`,
    };
  } catch (err) {
    console.error('[ByeMoney Get Wallet Transactions Error]:', err);
    return { success: false, ...empty, error: 'خطا در برقراری ارتباط با سامانه پرداخت ByeMoney.' };
  }
}
