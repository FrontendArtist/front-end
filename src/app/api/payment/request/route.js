import { getCourseCart, purchaseCourseCart, topUpCourseCart } from '@/lib/courseCartApi';
import { getServerSession } from 'next-auth';
import { paymentAuthOptions } from '@/lib/auth';
import { NextResponse } from 'next/server';
import { requestSepToken, SEP_GATEWAY_ACTION_URL } from '@/lib/sepPayment';
import { createGatewayTopUp, createAttempt, findAttempt, claimTokenIssue, completeTokenIssue,
    recordGatewayOutcome, deliverGatewayOutcome } from '@/lib/gatewayTopUp';

import { getSepMockEnvironmentError, isSepMockEnabled } from '@/lib/sepMock';
import { getCourseCheckout } from '@/lib/courseCheckoutApi';
import { purchaseCourseWithByeMoney } from '@/lib/byeMoneyApi';
import { callByeMoneyCheckoutBatch, isBatchUuid } from '@/lib/checkoutBatchRoute';
import { buyerFacingText } from '@/lib/buyerFacingText';
import { invalidateProductsCache } from '@/lib/revalidateCache';


function getPaymentRedirectUrl(request) {
    if (isSepMockEnabled()) return new URL('/api/payment/verify', request.url).toString();
    let redirectUrl = process.env.SEP_REDIRECT_URL;
    if (!redirectUrl || redirectUrl.includes('yourdomain.com')) {
        if (process.env.NODE_ENV === 'production') {
            throw new Error('SEP_REDIRECT_URL در پروداکشن باید با آدرس واقعی تنظیم شود.');
        }
        const host = request.headers.get('x-forwarded-host') || request.headers.get('host') || 'tarhelahi.ir';
        const proto = request.headers.get('x-forwarded-proto') || (host.includes('localhost') ? 'http' : 'https');
        redirectUrl = `${proto}://${host}/api/payment/verify`;
    }
    return redirectUrl;
}

/**
 * ─────────────────────────────────────────────────────────────────────────────
 * POST /api/payment/request
 * درخواست دریافت توکن پرداخت از سپ (سامان کیش) و آماده‌سازی هدایت کاربر به درگاه
 * ─────────────────────────────────────────────────────────────────────────────
 */
export async function POST(request) {
    const mockEnvironmentError = getSepMockEnvironmentError();
    if (mockEnvironmentError) {
        return NextResponse.json({ success: false, message: mockEnvironmentError }, { status: 400 });
    }
    // آدرس بازگشت پیش از هر اثر جانبی (شارژ، تلاش پرداخت) بررسی می‌شود
    let redirectUrl;
    try {
        redirectUrl = getPaymentRedirectUrl(request);
    } catch (error) {
        console.error('[POST /api/payment/request Config Error]:', error);
        return NextResponse.json({ success: false, message: 'پیکربندی درگاه پرداخت کامل نیست.' }, { status: 500 });
    }
    // 1. بررسی سشن و هویت کاربر
    const session = await getServerSession(paymentAuthOptions);
    if (!session?.user?.id) {
        return NextResponse.json(
            { success: false, message: 'برای انجام پرداخت باید وارد حساب کاربری خود شوید.' },
            { status: 401 }
        );
    }

    try {
        const body = await request.json();
        if (body.paymentType === 'light_topup' || body.paymentType === 'course_purchase' || body.paymentType === 'course_cart' || body.paymentType === 'multi_origin_checkout') {
            const isCoursePurchase = body.paymentType === 'course_purchase';
            const isCourseCart = body.paymentType === 'course_cart';
            const isMultiOriginCheckout = body.paymentType === 'multi_origin_checkout';
            let cartTopUp = null;
            let batchResponse = null;
            let amountNoor = body.amountNoor;
            let pendingItems = [];
            if (!session.user.jwt) {
                return NextResponse.json({ success: false, message: 'نشست شما معتبر نیست.' }, { status: 401 });
            }
            if (isMultiOriginCheckout) {
                const batchId = typeof body.batchId === 'string' ? body.batchId.trim() : '';
                const quoteVersion = typeof body.quoteVersion === 'string' ? body.quoteVersion.trim() : '';
                if (!isBatchUuid(batchId)) {
                    return NextResponse.json(
                        { success: false, code: 'BATCH_INVALID', message: 'شناسه دسته تسویه معتبر نیست.', batchId: null, lines: [] },
                        { status: 400, headers: { 'Cache-Control': 'no-store' } },
                    );
                }
                if (!isBatchUuid(quoteVersion)) {
                    return NextResponse.json(
                        { success: false, code: 'BATCH_INVALID', message: 'نسخه پیشنهاد قیمت معتبر نیست.', batchId, lines: [] },
                        { status: 400, headers: { 'Cache-Control': 'no-store' } },
                    );
                }
                const payRes = await callByeMoneyCheckoutBatch({
                    jwt: session.user.jwt,
                    method: 'POST',
                    path: `/${encodeURIComponent(batchId)}/pay`,
                    body: { quoteVersion },
                });
                if (!payRes.ok) {
                    const errData = payRes.data || {};
                    return NextResponse.json(
                        {
                            success: false,
                            code: errData.code || 'BATCH_CONFLICT',
                            message: buyerFacingText(errData.error || 'شروع پرداخت ممکن نیست.', errData.code),
                            batchId: errData.batchId ?? batchId,
                            lines: Array.isArray(errData.lines) ? errData.lines : [],
                        },
                        { status: payRes.status, headers: { 'Cache-Control': 'no-store' } },
                    );
                }
                const batch = payRes.data?.batch || null;
                const serverTopUp = payRes.data?.topUp || null;
                if (!batch) {
                    return NextResponse.json(
                        { success: false, code: 'BATCH_UNAVAILABLE', message: 'پاسخ سامانه مالی معتبر نیست.', batchId, lines: [] },
                        { status: 503, headers: { 'Cache-Control': 'no-store' } },
                    );
                }
                if (payRes.status === 202 || !serverTopUp) {
                    if (batch.status === 'Paid') {
                        invalidateProductsCache();
                    }
                    return NextResponse.json(
                        { success: true, batch, gateway: null },
                        { status: payRes.status, headers: { 'Cache-Control': 'no-store' } },
                    );
                }
                const serverAmountRial = Number(serverTopUp.amountRial);
                if (!serverTopUp.topUpRequestId || !serverTopUp.clientReferenceId || !Number.isSafeInteger(serverAmountRial) || serverAmountRial <= 0) {
                    return NextResponse.json(
                        { success: false, code: 'BATCH_UNAVAILABLE', message: 'مبلغ ریالی یا شناسهٔ شارژ در پاسخ سامانه مالی معتبر نیست.', batchId, lines: [] },
                        { status: 503, headers: { 'Cache-Control': 'no-store' } },
                    );
                }
                batchResponse = batch;
                cartTopUp = {
                    topUpRequestId: serverTopUp.topUpRequestId,
                    clientReferenceId: serverTopUp.clientReferenceId,
                    amountRial: serverAmountRial,
                };
            }
            if (isCourseCart) {
                if (typeof body.cartId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.cartId)) {
                    return NextResponse.json({ success: false, message: 'شناسه سبد معتبر نیست.' }, { status: 400 });
                }
                const confirmedQuote = body.expectedReservationId !== undefined || body.expectedTotalInNoor !== undefined
                    ? { expectedReservationId: body.expectedReservationId, expectedTotalInNoor: body.expectedTotalInNoor }
                    : null;
                const checkout = await getCourseCart(body.cartId, session.user.jwt);
                if (checkout.status === 'Paid') return NextResponse.json({ success: true, paidWithWallet: true, data: checkout });
                const isCartPayable = checkout.status === 'Ready' || checkout.status === 'AwaitingTopUp' || Boolean(checkout.isUnderReview) || checkout.topUpStatus === 'UnderReview' || checkout.topUpStatus === 'Pending';
                if (!isCartPayable) return NextResponse.json({ success: false, message: 'سبد برای پرداخت آماده نیست؛ نتیجه قبلی را در حساب کاربری پیگیری کنید.' }, { status: 409 });
                if (checkout.status === 'Ready' && checkout.shortfallInNoor === 0) {
                    const data = confirmedQuote
                        ? await purchaseCourseCart(body.cartId, session.user.jwt, undefined, confirmedQuote)
                        : await purchaseCourseCart(body.cartId, session.user.jwt);
                    invalidateProductsCache();
                    return NextResponse.json({ success: true, paidWithWallet: true, data });
                }
                cartTopUp = confirmedQuote
                    ? await topUpCourseCart(body.cartId, session.user.jwt, confirmedQuote)
                    : await topUpCourseCart(body.cartId, session.user.jwt);
                amountNoor = checkout.shortfallInNoor || (cartTopUp?.amountRial ? Math.ceil(cartTopUp.amountRial / 1000) : 1);
            }
            if (isCoursePurchase) {
                if (typeof body.externalCourseId !== 'string' || !body.externalCourseId.trim() || body.externalCourseId.length > 100) {
                    return NextResponse.json({ success: false, message: 'شناسه دوره معتبر نیست.' }, { status: 400 });
                }
                const checkout = await getCourseCheckout(body.externalCourseId, session.user.jwt);
                if (checkout.purchaseStatus !== 'NotPurchased') {
                    return NextResponse.json({ success: false, message: 'خرید این دوره قبلاً ثبت شده است؛ وضعیت آن را در دوره‌های من پیگیری کنید.' }, { status: 409 });
                }
                if (checkout.shortfallInNoor === 0) {
                    const purchase = await purchaseCourseWithByeMoney({ externalCourseId: body.externalCourseId, jwt: session.user.jwt });
                    return NextResponse.json({ ...purchase, paidWithWallet: purchase.success }, { status: purchase.success ? 200 : 409 });
                }
                amountNoor = checkout.shortfallInNoor;
                pendingItems = [{ itemType: 1, externalId: checkout.externalCourseId, priceNoorSnapshot: checkout.priceInNoor }];
            }
            if (!isMultiOriginCheckout && (!Number.isSafeInteger(amountNoor) || amountNoor <= 0)) {
                return NextResponse.json({ success: false, message: 'مقدار نور معتبر نیست.' }, { status: 400 });
            }
            const topUp = cartTopUp || (isCoursePurchase
                ? await createGatewayTopUp(amountNoor, session.user.jwt, pendingItems)
                : await createGatewayTopUp(amountNoor, session.user.jwt));
            const resNum = topUp.clientReferenceId;
            const matchesAttempt = candidate => candidate && topUp.topUpRequestId &&
                candidate.resNum === resNum && candidate.topUpRequestId === topUp.topUpRequestId &&
                Number.isSafeInteger(Number(topUp.amountRial)) && Number(topUp.amountRial) > 0 &&
                Number(candidate.amountRial) === Number(topUp.amountRial);
            let attempt = await findAttempt(resNum);
            if (!attempt) {
                try {
                    attempt = await createAttempt(topUp);
                    if (!matchesAttempt(attempt)) {
                        throw new Error('پاسخ ثبت تلاش پرداخت معتبر نیست.');
                    }
                } catch (error) {
                    // پاسخ درج ممکن است گم شده باشد یا درخواست موازی برنده شده باشد.
                    console.error('[PAYMENT_ATTEMPT_CREATE_FAILED]', {
                        stage: 'before_token_claim', status: Number.isInteger(error?.status) ? error.status : null,
                    });
                    attempt = await findAttempt(resNum);
                }
            }
            if (!attempt) {
                return NextResponse.json({
                    success: false,
                    code: 'PAYMENT_ATTEMPT_NOT_READY',
                    message: 'ثبت تلاش پرداخت انجام نشد و این درخواست به درگاه نرسید. لطفاً دوباره تلاش کنید.',
                    ...(isMultiOriginCheckout ? { batchId: batchResponse.batchId || body.batchId } : {}),
                }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
            }
            if (!matchesAttempt(attempt)) {
                console.error('[PAYMENT_ATTEMPT_MISMATCH]', { stage: 'before_token_claim' });
                return NextResponse.json({
                    success: false, code: 'PAYMENT_ATTEMPT_MISMATCH',
                    message: 'اطلاعات تلاش پرداخت معتبر نیست. لطفاً وضعیت خرید را بررسی کنید.',
                }, { status: 409, headers: { 'Cache-Control': 'no-store' } });
            }
            const POST_TOKEN_ATTEMPT_STATUSES = new Set([
                'verifying',
                'verified',
                'confirmed',
                'reverse_required',
                'reversed',
                'review',
                'financial_review',
                'pending_sync',
            ]);
            const tokenClaim = await claimTokenIssue(resNum);
            if (!tokenClaim?.claimed || !tokenClaim?.leaseUntil) {
                const isInFlight = tokenClaim?.reason === 'in_flight';
                return NextResponse.json(
                    {
                        success: false,
                        code: 'PAYMENT_ALREADY_IN_PROGRESS',
                        message: isInFlight
                            ? 'درخواست پرداخت همین سفارش در حال اتصال به درگاه است. لطفاً چند لحظه صبر کنید.'
                            : 'وضعیت پرداخت قبلی در حال بررسی یا ثبت است. لطفاً پیش از پرداخت جدید، نتیجه را مشاهده کنید.',
                        ...(isMultiOriginCheckout ? { batchId: batchResponse?.batchId || body.batchId } : {}),
                    },
                    { status: 409, headers: { 'Cache-Control': 'no-store' } },
                );
            }
            const leaseUntil = tokenClaim.leaseUntil;
            attempt = tokenClaim.attempt || attempt;
            const hadIssuedToken = Boolean(tokenClaim.hadIssuedToken || tokenClaim.status === 'token_issued' || attempt?.status === 'token_issued');
            const tokenResult = await requestSepToken({
                amount: topUp.amountRial,
                resNum,
                redirectUrl,
                cellNumber: session.user.phoneNumber || null,
            });
            if (!tokenResult.success) {
                if (hadIssuedToken || !tokenResult.definitiveRejection || attempt?.tokenIssuedAtUtc) {
                    await completeTokenIssue(resNum, leaseUntil, 'release').catch(() => {});
                    return NextResponse.json({ success: false, message: tokenResult.errorDesc || 'دریافت توکن انجام نشد.' }, { status: 502 });
                }
                // در شکست یا نامعلوم‌بودن بازخوانی، هرگز به دادهٔ قبلی تکیه نکن و Unpaid ثبت نکن.
                let latestAttempt = null;
                try {
                    latestAttempt = await findAttempt(resNum);
                } catch {
                    await completeTokenIssue(resNum, leaseUntil, 'release').catch(() => {});
                    return NextResponse.json(
                        { success: false, message: tokenResult.errorDesc || 'دریافت توکن انجام نشد. وضعیت پرداخت نیازمند بررسی است.' },
                        { status: 502 },
                    );
                }
                if (!latestAttempt) {
                    await completeTokenIssue(resNum, leaseUntil, 'release').catch(() => {});
                    return NextResponse.json(
                        { success: false, message: tokenResult.errorDesc || 'دریافت توکن انجام نشد. وضعیت پرداخت نیازمند بررسی است.' },
                        { status: 502 },
                    );
                }
                if (POST_TOKEN_ATTEMPT_STATUSES.has(latestAttempt.status)) {
                    await completeTokenIssue(resNum, leaseUntil, 'release').catch(() => {});
                    return NextResponse.json(
                        {
                            success: false,
                            code: 'PAYMENT_ALREADY_IN_PROGRESS',
                            message: 'وضعیت پرداخت قبلی در حال بررسی یا ثبت است. لطفاً پیش از پرداخت جدید، نتیجه را مشاهده کنید.',
                            ...(isMultiOriginCheckout ? { batchId: batchResponse?.batchId || body.batchId } : {}),
                        },
                        { status: 409, headers: { 'Cache-Control': 'no-store' } },
                    );
                }
                if (latestAttempt.status !== 'created' || latestAttempt.refNum || latestAttempt.tokenIssuedAtUtc) {
                    await completeTokenIssue(resNum, leaseUntil, 'release').catch(() => {});
                    return NextResponse.json({ success: false, message: tokenResult.errorDesc || 'دریافت توکن انجام نشد.' }, { status: 502 });
                }
                const failureUpdate = await completeTokenIssue(
                    resNum, leaseUntil, 'pending_sync',
                    { lastError: tokenResult.errorCode || 'TOKEN_FAILED' },
                ).catch(() => null);
                if (!failureUpdate?.updated || failureUpdate.conflict || failureUpdate.status !== 'pending_sync') {
                    return NextResponse.json({
                        success: false,
                        code: 'PAYMENT_ALREADY_IN_PROGRESS',
                        message: 'وضعیت پرداخت قبلی نیازمند بررسی است.',
                        ...(isMultiOriginCheckout ? { batchId: batchResponse?.batchId || body.batchId } : {}),
                    }, { status: 409, headers: { 'Cache-Control': 'no-store' } });
                }
                const recorded = await recordGatewayOutcome(latestAttempt, {
                    stage: 'callback', kind: 'Unpaid',
                    bankResultCode: tokenResult.errorCode || 'TOKEN_FAILED',
                    rawPayload: { tokenRequest: {
                        success: false, errorCode: tokenResult.errorCode, errorDesc: tokenResult.errorDesc,
                    } },
                });
                await deliverGatewayOutcome(recorded).catch(() => ({ ok: false }));
                return NextResponse.json({ success: false, message: tokenResult.errorDesc || 'دریافت توکن انجام نشد.' }, { status: 502 });
            }
            let completed;
            try {
                completed = await completeTokenIssue(resNum, leaseUntil, 'token_issued');
                if (completed?.conflict) {
                    return NextResponse.json(
                        {
                            success: false,
                            code: 'PAYMENT_ALREADY_IN_PROGRESS',
                            message: 'وضعیت پرداخت قبلی در حال بررسی یا ثبت است. لطفاً پیش از پرداخت جدید، نتیجه را مشاهده کنید.',
                            ...(isMultiOriginCheckout ? { batchId: batchResponse?.batchId || body.batchId } : {}),
                        },
                        { status: 409, headers: { 'Cache-Control': 'no-store' } },
                    );
                }
                if (!completed?.updated || completed.status !== 'token_issued') {
                    throw new Error('ثبت وضعیت صدور توکن در سامانه انجام نشد.');
                }
                attempt = completed.attempt || attempt;
            } catch (updateError) {
                console.error('[SEP Token Issued Update Error]:', updateError);
                return NextResponse.json(
                    {
                        success: false,
                        message: 'ثبت وضعیت توکن پرداخت در سامانه با خطا مواجه شد.',
                    },
                    { status: 500 }
                );
            }
            if (isMultiOriginCheckout) {
                return NextResponse.json(
                    {
                        success: true,
                        batch: batchResponse,
                        gateway: {
                            token: tokenResult.token,
                            gatewayUrl: tokenResult.gatewayUrl || SEP_GATEWAY_ACTION_URL,
                            resNum: attempt.resNum || topUp.clientReferenceId,
                            amount: topUp.amountRial,
                        },
                    },
                    { status: 200, headers: { 'Cache-Control': 'no-store' } },
                );
            }
            return NextResponse.json({
                success: true,
                ...(isCourseCart ? { topUpRequestId: topUp.topUpRequestId } : {}),
                token: tokenResult.token,
                gatewayUrl: tokenResult.gatewayUrl || SEP_GATEWAY_ACTION_URL,
                resNum: attempt.resNum || topUp.clientReferenceId,
                amount: topUp.amountRial,
            });
        }
        // پرداخت سفارش استرپی (orderId) برای خرید تازه بسته شده است؛ خرید فقط از سبد بای‌مانی (course_cart) انجام می‌شود.
        // payment/verify برای توکن‌های قبلاً صادرشده دست‌نخورده می‌ماند.
        return NextResponse.json(
            { success: false, message: 'پرداخت سفارش قدیمی از این مسیر بسته شده است. لطفاً خرید را از سبد خرید انجام دهید.' },
            { status: 410 }
        );

    } catch (error) {
        console.error('[POST /api/payment/request Error]:', error);
        return NextResponse.json(
            { success: false, ...(error.code ? { code: error.code } : {}), message: buyerFacingText(error.message, error.reason || error.code) || 'خطای غیرمنتظره در ثبت درخواست پرداخت' },
            { status: error.code === 'CART_STALE_QUOTE' ? 409 : 500 }
        );
    }
}
