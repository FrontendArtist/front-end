import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import {
    verifySepTransaction,
    reverseSepTransaction,
    getSepErrorMessage,
    SEP_TERMINAL_ID,
} from '@/lib/sepPayment';
import { ORDER_STATUS, PAYMENT_STATUS, isOrderPaid } from '@/lib/constants/orderConstants';
import { STRAPI_API_URL } from '@/lib/api';
import { findAttempt } from '@/lib/gatewayTopUp';

import { processGatewayTopUpCallback } from '@/lib/processGatewayTopUpCallback';

import { getSepMockEnvironmentError, isSepMockEnabled } from '@/lib/sepMock';
import { invalidateProductsCache } from '@/lib/revalidateCache';

const STRAPI_BASE_URL = STRAPI_API_URL;
const STRAPI_TOKEN = process.env.STRAPI_API_TOKEN;

function bankCallbackFields(params) {
    const fields = ['Token', 'ResNum', 'RefNum', 'State', 'Status', 'TerminalId', 'MID',
        'Rrn', 'RRN', 'TraceNo', 'Amount', 'Wage', 'AffectiveAmount', 'SecurePan', 'HashedCardNumber'];
    const output = {};
    for (const field of fields) {
        if (params[field] == null) continue;
        const value = String(params[field]);
        output[field] = field === 'SecurePan' && !value.includes('*') ? '[REDACTED]' : value;
    }
    return output;
}

/**
 * ─────────────────────────────────────────────────────────────────────────────
 * POST /api/payment/verify
 * آدرس بازگشت (Callback / RedirectUrl) شرکت پرداخت الکترونیک سامان (شاپرک)
 * ─────────────────────────────────────────────────────────────────────────────
 * شاپرک کاربر را پس از تکمیل یا انصراف با متد HTTP POST و فرم‌دیتا به این آدرس هدایت می‌کند.
 * 
 * ⚠️ نکته امنیتی بحرانی (SameSite Cookie):
 * به دلیل اینکه درخواست از دامنه شاپرک به صورت Cross-Site POST ارسال می‌شود، مرورگرها
 * کوکی‌های session (نظیر NextAuth) را به دلیل سیاست SameSite=Lax ارسال نمی‌کنند.
 * به همین دلیل، در این روت نباید به getServerSession تکیه شود. شناسایی سفارش صرفاً از
 * طریق ResNum بازگشتی از بانک و توکن سیستمی STRAPI_API_TOKEN انجام می‌پذیرد.
 * ─────────────────────────────────────────────────────────────────────────────
 */
export async function POST(request) {
    try {
        let params = {};

        const contentType = request.headers.get('content-type') || '';

        if (contentType.includes('application/x-www-form-urlencoded') || contentType.includes('multipart/form-data')) {
            const formData = await request.formData();
            for (const [key, value] of formData.entries()) {
                params[key] = value?.toString();
            }
        } else if (contentType.includes('application/json')) {
            params = await request.json();
        } else {
            // تلاش برای خواندن متن خام در صورت عدم تطابق هدر
            const text = await request.text();
            const searchParams = new URLSearchParams(text);
            for (const [key, value] of searchParams.entries()) {
                params[key] = value;
            }
        }

        return await handlePaymentVerification(params, request);
    } catch (error) {
        console.error('[SEP Callback POST Fatal Error]:', error);
        return redirectToResult({
            status: 'failed',
            message: 'خطای سیستمی در پردازش پاسخ درگاه بانکی',
        }, request);
    }
}

export async function GET(request) {
    try {
        const { searchParams } = new URL(request.url);
        const resNum = (searchParams.get('ResNum') || searchParams.get('resNum') || '').trim();

        if (resNum) {
            let topUpAttempt = null;
            try {
                topUpAttempt = await findAttempt(resNum);
            } catch (error) {
                console.error('[SEP GET TopUp Lookup Error]:', error);
            }

            if (topUpAttempt) {
                // درخواست‌های GET مستقیم مرورگر نباید وضعیت مالی یا دیتابیس را تغییر دهند
                if (topUpAttempt.status === 'confirmed') {
                    const resolvedTraceNo = topUpAttempt.traceNo || topUpAttempt.rrn;
                    return redirectToResult({
                        orderType: 'light_topup',
                        status: 'success',
                        ...(resolvedTraceNo ? { traceNo: resolvedTraceNo } : {}),
                        topUpId: topUpAttempt.topUpRequestId,
                    }, request);
                }
                if (topUpAttempt.status === 'cancelled') {
                    return redirectToResult({
                        orderType: 'light_topup',
                        topUpId: topUpAttempt.topUpRequestId,
                        status: 'cancel',
                        message: 'فرایند پرداخت در درگاه بانکی سامان لغو شد.',
                    }, request);
                }
                if (topUpAttempt.status === 'reversed') {
                    return redirectToResult({
                        orderType: 'light_topup',
                        topUpId: topUpAttempt.topUpRequestId,
                        status: 'failed',
                        message: 'مبلغ پرداختی به حساب شما برگشت داده شد.',
                    }, request);
                }

                return redirectToResult({
                    orderType: 'light_topup',
                    topUpId: topUpAttempt.topUpRequestId,
                    status: 'failed',
                    message: 'وضعیت پرداخت در حال بررسی است.',
                }, request);
            }
        }

        const params = {};
        for (const [key, value] of searchParams.entries()) {
            params[key] = value;
        }

        return await handlePaymentVerification(params, request);
    } catch (error) {
        console.error('[SEP Callback GET Fatal Error]:', error);
        return redirectToResult({
            status: 'failed',
            message: 'خطای سیستمی در پردازش اطلاعات پرداخت',
        }, request);
    }
}

/**
 * پردازش و اعتبارسنجی تراکنش، استعلام از دیتابیس، تایید بانکی و فعال‌سازی سفارش
 */
async function handlePaymentVerification(params, request) {
    const mockEnvironmentError = getSepMockEnvironmentError();
    if (mockEnvironmentError) return redirectToResult({ status: 'failed', message: mockEnvironmentError }, request);
    // 1. استخراج فیلدهای ارسالی سپ
    const state = (params.State || params.state || '').trim();
    const status = (params.Status || params.status || '').trim();
    const resNum = (params.ResNum || params.resNum || '').trim(); // شناسه سفارش ما
    const refNum = (params.RefNum || params.refNum || '').trim(); // رسید دیجیتالی سپ
    const traceNo = (params.TraceNo || params.traceNo || '').trim(); // شماره پیگیری
    const terminalId = params.TerminalId || params.MID || '';
    const rrn = (params.RRN || params.rrn || '').trim();
    const securePan = (params.SecurePan || params.securePan || '').trim();
    const hashedCardNumber = (params.HashedCardNumber || params.hashedCardNumber || '').trim();

    console.log('[SEP Payment Callback Received]:', {
        state,
        status,
        resNum,
        refNum,
        traceNo,
        rrn,
        terminalId,
    });

    // اگر شناسه سفارش وجود نداشته باشد امکان پیگیری نیست
    if (!resNum) {
        return redirectToResult({
            status: 'failed',
            message: 'شناسه سفارش (ResNum) در اطلاعات دریافتی از بانک یافت نشد.',
        }, request);
    }

    let topUpAttempt = null;
    try {
        topUpAttempt = await findAttempt(resNum);
    } catch (error) {
        if (resNum.startsWith('TR-')) {
            console.error('[SEP TopUp Attempt Lookup Error]:', error);
            return redirectToResult({ status: 'failed', message: 'وضعیت شارژ در حال بررسی است.' }, request);
        }
    }
    if (topUpAttempt) {
        return processGatewayTopUpCallback({ attempt: topUpAttempt, state, status, refNum, traceNo, request,
            terminalId, callbackParams: bankCallbackFields(params),
            result: (query) => redirectToResult({ orderType: 'light_topup', topUpId: topUpAttempt.topUpRequestId, ...query }, request) });
    }

    // 2. واکشی سفارش از استراپی با توکن سیستمی STRAPI_TOKEN
    const order = await fetchOrderFromStrapi(resNum);

    if (!order) {
        return redirectToResult({
            status: 'failed',
            orderId: resNum,
            refNum: refNum || traceNo,
            message: 'سفارش متناظر در پایگاه داده فروشگاه یافت نشد.',
        }, request);
    }

    const orderDocId = order.documentId || String(order.id);
    const orderTomanPrice = Number(order.totalPrice || order.attributes?.totalPrice || 0);
    const expectedRialPrice = Math.round(orderTomanPrice * 10);

    // 3. بررسی پیشگیری از Double Spending (آیا سفارش قبلاً پرداخت و تایید شده است؟)
    if (isOrderPaid(order)) {
        console.log(`[SEP Callback] Order ${orderDocId} is already paid. Skipping verification.`);
        return redirectToResult({
            status: 'success',
            orderId: orderDocId,
            refNum: order.refNum || refNum || traceNo,
            traceNo: order.traceNo || traceNo,
        }, request);
    }

    // 4. بررسی وضعیت اولیه بازگشتی از بانک (State)
    // اگر State برابر OK نباشد، کاربر پرداخت را لغو کرده یا تراکنش در شاپرک ناموفق بوده است
    if (state !== 'OK' || !refNum) {
        const errorDesc = getSepErrorMessage(state) || 'پرداخت در درگاه لغو شد یا با خطا مواجه گردید.';
        console.warn('[SEP Callback State Not OK]:', { state, errorDesc, resNum });

        // A failed attempt does not cancel the order or prevent another payment attempt.
        await updateOrderInStrapi(orderDocId, {
            notes: appendOrderNote(order.notes, `❌ پرداخت ناموفق در درگاه: ${errorDesc} (کد وضعیت: ${state})`),
        });

        const isCanceled = state === 'CanceledByUser';
        return redirectToResult({
            status: isCanceled ? 'cancel' : 'failed',
            orderId: orderDocId,
            message: errorDesc,
        }, request);
    }

    // 5. فراخوانی متد رسمی وریفای سپ (VerifyTransaction)
    console.log('[SEP Verifying Transaction]:', { refNum, terminalNumber: terminalId });
    const verifyResult = await verifySepTransaction({
        refNum: refNum,
        terminalNumber: terminalId,
    });

    console.log('[SEP Verify Result]:', verifyResult);

    // 6. ارزیابی نتیجه وریفای
    if (!verifyResult.success) {
        const errorMsg = verifyResult.resultDescription || 'تایید تراکنش از سمت بانک با خطا مواجه شد.';
        console.error('[SEP Verify Failed]:', errorMsg);

        await updateOrderInStrapi(orderDocId, {
            notes: appendOrderNote(order.notes, `❌ عدم تایید تراکنش توسط بانک: ${errorMsg} (کد: ${verifyResult.resultCode})`),
        });

        return redirectToResult({
            status: 'failed',
            orderId: orderDocId,
            refNum: refNum,
            message: errorMsg,
        }, request);
    }

    // 7. اعتبارسنجی تطابق مبلغ پرداخت‌شده با مبلغ فاکتور (Security Check)
    const paidRialAmount = Number(verifyResult.transactionDetail?.OrginalAmount || verifyResult.transactionDetail?.AffectiveAmount || 0);
    if (paidRialAmount > 0 && paidRialAmount !== expectedRialPrice) {
        console.error('[SEP Amount Mismatch Alert!]:', {
            paidRialAmount,
            expectedRialPrice,
            orderDocId,
        });

        // اقدام به بازگشت وجه (Reverse) به دلیل مغایرت مبلغ
        try {
            await reverseSepTransaction({ refNum, terminalNumber: terminalId });
        } catch (revErr) {
            console.error('[SEP Auto-Reverse Error]:', revErr);
        }

        await updateOrderInStrapi(orderDocId, {
            paymentStatus: PAYMENT_STATUS.FAILED,
            orderStatus: ORDER_STATUS.CANCELLED,
            notes: appendOrderNote(order.notes, `🚨 هشدار مغایرت مبلغ: مبلغ پرداخت‌شده (${paidRialAmount} ریال) با مبلغ سفارش (${expectedRialPrice} ریال) مطابقت ندارد. دستور برگشت وجه صادر شد.`),
        });

        return redirectToResult({
            status: 'failed',
            orderId: orderDocId,
            refNum: refNum,
            message: 'مبلغ پرداختی با مبلغ فاکتور سفارش مطابقت ندارد و وجه به حساب شما بازگردانده خواهد شد.',
        }, request);
    }

    // 8. پرداخت با موفقیت کامل تایید شد: ذخیره اطلاعات در فیلدهای اختصاصی دیتابیس استراپی
    const transactionDetail = verifyResult.transactionDetail || {};
    const finalTraceNo = transactionDetail.StraceNo || traceNo || refNum;
    const finalRrn = transactionDetail.RRN || rrn || '';
    const finalMaskedPan = transactionDetail.MaskedPan || securePan || '';
    const finalHashedPan = transactionDetail.HashedPan || hashedCardNumber || '';

    const orderUpdatePayload = {
        orderStatus: ORDER_STATUS.PAID,
        paymentStatus: PAYMENT_STATUS.PAID,
        rejectionReason: null,
        trackingNumber: finalTraceNo,
        // فیلدهای اختصاصی ساختاریافته سپ
        refNum: refNum,
        traceNo: finalTraceNo,
        rrn: finalRrn,
        securePan: finalMaskedPan,
        hashedCardNumber: finalHashedPan,
        paymentDate: new Date().toISOString(),
        notes: appendOrderNote(
            order.notes,
            `✅ پرداخت موفق درگاه سامان (سپ)\nرسید دیجیتال (RefNum): ${refNum}\nکد رهگیری: ${finalTraceNo}\nشماره مرجع (RRN): ${finalRrn}\nشماره کارت: ${finalMaskedPan}\nتاریخ تراکنش: ${transactionDetail.StraceDate || new Date().toLocaleString('fa-IR')}`
        ),
    };

    let updateResult = await updateOrderInStrapi(orderDocId, orderUpdatePayload, order.id);

    // در پاسخ نامطمئن (timeout یا خطای شبکه/5xx غیرقطعی)، ابتدا وضعیت واقعی سفارش را بدون تکرار PUT بررسی کن.
    if (!updateResult.ok && updateResult.outcome === 'uncertain') {
        const refetchedOrder = await fetchOrderFromStrapi(orderDocId);
        if (refetchedOrder && isOrderPaid(refetchedOrder)) {
            console.log(`[SEP Callback] Order ${orderDocId} confirmed as paid via read-back after uncertain PUT response.`);
            updateResult = { ok: true, data: refetchedOrder };
        }
    }

    // بک‌اند ممکن است نوشتن paid را برای سفارش لغوشده نپذیرد و آن را به بررسی دستی ببرد؛
    // در این حالت نتیجهٔ ذخیره‌شده ملاک است و دسترسی/کوپن/موفقیت نمایش داده نمی‌شود.
    if (updateResult.ok && typeof updateResult.data === 'object' && !isOrderPaid(updateResult.data)) {
        console.warn(`[SEP Callback] Order ${orderDocId} was not saved as paid by backend (late payment on canceled order).`);
        return redirectToResult({
            status: 'financial_review',
            orderId: orderDocId,
            refNum: refNum,
            traceNo: finalTraceNo,
            message: 'پرداخت شما از بانک تأیید شد، اما این سفارش پیش‌تر لغو شده بود و در صف بررسی مالی قرار گرفت. نتیجه (تأیید یا بازگشت وجه) پس از بررسی اعلام می‌شود.',
        }, request);
    }

    // اگر ثبت سفارش در استرپی پس از تأیید بانک با rollback قطعی (مثل COURSE_ACCESS_DELIVERY_FAILED)
    // یا پاسخ نامطمئن (timeout/خطای شبکه) شکست خورد:
    // هیچ موفقیتی نمایش نده، کوپن مصرف نکن و دسترسی یا سبد را تغییر نده.
    if (!updateResult.ok) {
        console.error('[SEP Callback] Critical: Order paid persistence failed after bank verification.', {
            orderId: orderDocId,
            outcome: updateResult.outcome,
            status: updateResult.status,
            code: updateResult.code,
            refNum,
            traceNo: finalTraceNo,
        });

        return redirectToResult({
            status: 'order_verification_pending',
            orderId: orderDocId,
            refNum: refNum,
            traceNo: finalTraceNo,
            message: 'پرداخت شما تأیید شده است، اما تکمیل سفارش نیازمند بررسی است. لطفاً مجدداً پرداخت نکنید.',
        }, request);
    }

    try {
        revalidatePath('/admin/orders');
        revalidatePath('/profile/orders');
        revalidatePath(`/profile/orders/${orderDocId}`);
        invalidateProductsCache();
    } catch (revErr) {
        console.warn('[SEP Callback revalidatePath warning]:', revErr?.message);
    }

    // 9. فعال‌سازی خودکار دسترسی فصل‌ها و پاکسازی سبد برای کاربر در استراپی.
    // ثبت دسترسی دوره کامل از طریق lifecycle سفارش در بک‌اند (grantFullCourseAccess) روی تمام نسخه‌های Draft و Published
    // به‌صورت اتومیک انجام می‌شود تا بازنویسی کل لیست user.courses رخ ندهد.
    const orderUserId = order.user?.id || order.attributes?.user?.data?.id;
    if (orderUserId) {
        await grantUserAccessAndCredits(orderUserId, order, { skipCourseRelationOverwrite: true });
    }

    // 10. مصرف اتومیک کوپن تخفیف در استراپی پس از تأیید نهایی پرداخت
    const orderCouponCode = order.couponCode || order.attributes?.couponCode;
    if (orderCouponCode) {
        try {
            await fetch(`${STRAPI_BASE_URL}/api/coupons/consume`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${STRAPI_TOKEN}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ code: orderCouponCode })
            });
            console.log(`[SEP Callback] ✅ Successfully consumed coupon "${orderCouponCode}" for order ${orderDocId}`);
        } catch (couponConsumeErr) {
            console.error('[SEP Callback] Error consuming coupon:', couponConsumeErr);
        }
    }

    // 11. هدایت نهایی کاربر با کد وضعیت 303 (See Other) به صفحه نمایش نتیجه پرداخت
    return redirectToResult({
        status: 'success',
        orderId: orderDocId,
        refNum: refNum,
        traceNo: finalTraceNo,
    }, request);
}

/**
 * واکشی فقط‌خواندنی سفارش از Strapi با توکن سیستمی
 */
async function fetchOrderFromStrapi(orderIdentifier) {
    if (!orderIdentifier) return null;
    try {
        const findUrl = `${STRAPI_BASE_URL}/api/orders?filters[documentId][$eq]=${encodeURIComponent(orderIdentifier)}&populate[0]=items&populate[user][fields][0]=id`;
        const findRes = await fetch(findUrl, {
            headers: { Authorization: `Bearer ${STRAPI_TOKEN}` },
            cache: 'no-store',
        });

        if (findRes.ok) {
            const data = await findRes.json();
            const found = data?.data?.[0];
            if (found) return found;
        }

        // Fallback: اگر با documentId پیدا نشد، شاید شناسه عددی ارسال شده باشد
        if (!isNaN(Number(orderIdentifier))) {
            const numRes = await fetch(`${STRAPI_BASE_URL}/api/orders/${orderIdentifier}?populate[0]=items&populate[user][fields][0]=id`, {
                headers: { Authorization: `Bearer ${STRAPI_TOKEN}` },
                cache: 'no-store',
            });
            if (numRes.ok) {
                const numData = await numRes.json();
                return numData?.data || null;
            }
        }
    } catch (dbReadErr) {
        console.error('[SEP Callback DB Fetch Error]:', dbReadErr);
    }
    return null;
}

const KNOWN_DELIVERY_ERROR_CODES = [
    'COURSE_ACCESS_DELIVERY_FAILED',
    'COURSE_NOT_FOUND',
    'INVALID_COURSE_ITEM',
    'ORDER_USER_NOT_FOUND',
];

/**
 * آپدیت سفارش در Strapi v5 با تفکیک دقیق rollback قطعی، رد درخواست و پاسخ نامطمئن
 * @returns {Promise<{ ok: true, data: any } | { ok: false, outcome: 'rolled_back' | 'uncertain' | 'rejected', status: number | null, code: string | null, error: string }>}
 */
async function updateOrderInStrapi(documentId, data, numericId = null) {
    if (!documentId && !numericId) {
        console.error('[updateOrderInStrapi] No order identifier provided.');
        return { ok: false, outcome: 'rejected', status: null, code: 'MISSING_ORDER_ID', error: 'No order identifier provided.' };
    }
    if (!STRAPI_TOKEN) {
        console.error('[updateOrderInStrapi] STRAPI_TOKEN is missing in environment variables.');
        return { ok: false, outcome: 'rejected', status: null, code: 'MISSING_STRAPI_TOKEN', error: 'STRAPI_TOKEN is missing.' };
    }

    const identifiersToTry = [documentId, numericId ? String(numericId) : null].filter(Boolean);
    let lastFailure = { ok: false, outcome: 'rejected', status: null, code: null, error: 'Order update failed.' };

    for (let i = 0; i < identifiersToTry.length; i++) {
        const id = identifiersToTry[i];
        const hasNextFallback = i < identifiersToTry.length - 1;
        try {
            const url = `${STRAPI_BASE_URL}/api/orders/${id}`;
            const res = await fetch(url, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${STRAPI_TOKEN}`,
                },
                cache: 'no-store',
                body: JSON.stringify({ data }),
            });

            if (res.ok) {
                console.log(`[updateOrderInStrapi] Successfully updated order ${id}.`);
                const body = await res.json?.().catch(() => null);
                return { ok: true, data: body?.data || true };
            }

            const errText = await res.text?.().catch(() => '') || '';
            let parsedErr = null;
            if (errText) {
                try {
                    parsedErr = JSON.parse(errText);
                } catch {
                    parsedErr = null;
                }
            }
            const errorCode =
                parsedErr?.code ||
                parsedErr?.error?.details?.code ||
                KNOWN_DELIVERY_ERROR_CODES.find((code) => errText.includes(code)) ||
                null;
            const errorMessage =
                parsedErr?.error?.message ||
                (typeof parsedErr?.error === 'string' ? parsedErr.error : '') ||
                errText ||
                res.statusText ||
                'Order update failed.';

            console.warn(`[updateOrderInStrapi] Attempt with id "${id}" failed (${res.status} ${res.statusText}):`, errText);

            if (errorCode && KNOWN_DELIVERY_ERROR_CODES.includes(errorCode)) {
                return {
                    ok: false,
                    outcome: 'rolled_back',
                    status: res.status || 500,
                    code: errorCode,
                    error: errorMessage,
                };
            }

            // فقط در صورت پیدا نشدن خود سفارش (404 واقعی سفارش بدون کد خطای تحویل) می‌توان با شناسه عددی به‌صورت ایمن تلاش کرد
            const isOrderNotFound =
                res.status === 404 &&
                ((!errorCode && (parsedErr?.error?.name === 'NotFoundError' || !parsedErr?.error?.name)) ||
                    errorCode === 'ORDER_NOT_FOUND');

            if (isOrderNotFound && hasNextFallback) {
                lastFailure = { ok: false, outcome: 'rejected', status: 404, code: errorCode, error: errorMessage };
                continue;
            }

            if (res.status >= 500 || res.status === 408 || res.status === 429) {
                return {
                    ok: false,
                    outcome: 'uncertain',
                    status: res.status,
                    code: errorCode,
                    error: errorMessage,
                };
            }

            return {
                ok: false,
                outcome: 'rejected',
                status: res.status || null,
                code: errorCode,
                error: errorMessage,
            };
        } catch (err) {
            console.error(`[updateOrderInStrapi Error for id "${id}"]:`, err);
            // خطای شبکه یا timeout: نتیجه نامطمئن است؛ تکرار PUT روی شناسه عددی مجاز نیست.
            return {
                ok: false,
                outcome: 'uncertain',
                status: null,
                code: err?.name === 'TimeoutError' || err?.name === 'AbortError' ? 'TIMEOUT' : 'NETWORK_ERROR',
                error: err?.message || String(err),
            };
        }
    }

    return lastFailure;
}

/**
 * افزودن متن گزارش به یادداشت‌های موجود سفارش
 */
function appendOrderNote(existingNotes, newNote) {
    if (!existingNotes) return newNote;
    return `${existingNotes.trim()}\n\n---\n${newNote}`;
}

/**
 * اعطای دسترسی به دوره‌ها/فصل‌ها و شارژ نور کاربر در صورت وجود در اقلام سفارش
 */
async function grantUserAccessAndCredits(userId, order, { skipCourseRelationOverwrite = false } = {}) {
    if (!userId || !STRAPI_TOKEN) return;

    try {
        const items = order.items || order.attributes?.items || [];

        // استخراج آیدی و اسلاگ دوره‌ها و فصل‌ها
        const courseIds = items
            .filter((i) => i.__component === 'order.course-order-item' || i.type === 'course')
            .map((i) => Number(i.courseId || i.id))
            .filter(Boolean);

        const courseSlugs = items
            .filter((i) => i.__component === 'order.course-order-item' || i.type === 'course')
            .map((i) => i.slug)
            .filter(Boolean);

        const chapterOrderItems = items.filter((i) => (i.__component === 'order.course-order-item' && (i.chapterId || i.chapterIntegrationId)) || i.type === 'chapter');
        const chapterIds = chapterOrderItems.map((i) => Number(i.chapterId || (typeof i.id === 'string' ? i.id.replace('chapter-', '') : i.id))).filter(Boolean);
        const chapterIntegrationIds = chapterOrderItems.map((i) => i.chapterIntegrationId).filter(Boolean).map(String)
            .filter(Boolean);

        // واکشی پروفایل کاربر
        const userRes = await fetch(`${STRAPI_BASE_URL}/api/users/${userId}?populate[courses][fields][0]=id`, {
            headers: { Authorization: `Bearer ${STRAPI_TOKEN}` },
        });

        if (!userRes.ok) return;
        const userData = await userRes.json();

        const updatePayload = {};

        if (!skipCourseRelationOverwrite && courseIds.length > 0) {
            console.warn('[SEP Callback] Skipping full-list overwrite of user.courses because order update failed; requires backend grantFullCourseAccess retry.');
        }

        if (chapterIds.length > 0) {
            const existingChapters = Array.isArray(userData.enrolledChapters)
                ? userData.enrolledChapters.map(Number)
                : [];
            updatePayload.enrolledChapters = [...new Set([...existingChapters, ...chapterIds])];
            const existingUuids = Array.isArray(userData.enrolledChapterIntegrationIds) ? userData.enrolledChapterIntegrationIds.map(String) : [];
            updatePayload.enrolledChapterIntegrationIds = [...new Set([...existingUuids, ...chapterIntegrationIds])];
        }

        // بررسی آیتم شارژ نور
        // ── حذف خودکار دوره‌ها و فصل‌های پرداخت‌شده از cartData کاربر در استراپی ──
        const prepareCartCleanup = (cartData) => {
            if (!cartData || !Array.isArray(cartData.state?.items)) return null;
            const currentCartItems = cartData.state.items;
            const remainingCartItems = currentCartItems.filter((cartItem) => {
                if (cartItem.type === 'course') {
                    const isPaidCourse = courseIds.includes(Number(cartItem.id)) ||
                                         courseIds.includes(Number(cartItem.courseId)) ||
                                         (cartItem.slug && courseSlugs.includes(cartItem.slug));
                    return !isPaidCourse;
                }
                if (cartItem.type === 'chapter') {
                    const rawChapId = Number(cartItem.chapterId || (typeof cartItem.id === 'string' ? cartItem.id.replace('chapter-', '') : cartItem.id));
                    const isPaidChap = chapterIds.includes(rawChapId);
                    const isParentCoursePaid = cartItem.courseId && courseIds.includes(Number(cartItem.courseId));
                    return !isPaidChap && !isParentCoursePaid;
                }
                return true;
            });

            if (remainingCartItems.length !== currentCartItems.length) {
                return {
                    ...cartData,
                    revision: cartData.revision ?? null,
                    state: {
                        ...cartData.state,
                        items: remainingCartItems,
                        itemsCount: remainingCartItems.length,
                        totalPrice: remainingCartItems.reduce((acc, it) => acc + (Number(it.price) || 0) * (Number(it.quantity) || 1), 0),
                    },
                    updatedAt: new Date().toISOString(),
                };
            }
            return null;
        };
        let cleanedCart = prepareCartCleanup(userData.cartData);

        if (Object.keys(updatePayload).length > 0) {
            await fetch(`${STRAPI_BASE_URL}/api/users/${userId}`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${STRAPI_TOKEN}`,
                },
                body: JSON.stringify(updatePayload),
            });
            console.log(`[SEP Callback] Granted courses/credits for user ${userId}`);
        }
        for (let retry = 0; cleanedCart && retry < 3; retry++) {
            // Re-read only the cart on a conflict, never retry the access/financial update.
            const cleaned = await fetch(`${STRAPI_BASE_URL}/api/users/${userId}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${STRAPI_TOKEN}` },
                body: JSON.stringify({ cartData: cleanedCart }),
            });
            if (cleaned.ok) break;
            if (cleaned.status !== 409 || retry === 2) {
                console.warn('[SEP Callback] Cart cleanup deferred:', cleaned.status);
                break;
            }
            const conflict = await cleaned.json();
            cleanedCart = prepareCartCleanup(conflict.cartData);
        }
    } catch (grantErr) {
        console.error('[grantUserAccessAndCredits Error]:', grantErr);
    }
}

/**
 * ریدایرکت کاربر با کد وضعیت 303 (See Other) به صفحه نمایش نتیجه پرداخت
 */
function redirectToResult(query, request) {
    const host = request.headers.get('x-forwarded-host') || request.headers.get('host') || 'tarhelahi.ir';
    const proto = request.headers.get('x-forwarded-proto') || (host.includes('localhost') ? 'http' : 'https');
    const baseUrl = isSepMockEnabled() ? new URL(request.url).origin : `${proto}://${host}`;

    const redirectUrl = new URL('/checkout/result', baseUrl);

    Object.entries(query).forEach(([key, val]) => {
        if (val !== undefined && val !== null && val !== '') {
            redirectUrl.searchParams.set(key, String(val));
        }
    });

    return NextResponse.redirect(redirectUrl.toString(), 303);
}
