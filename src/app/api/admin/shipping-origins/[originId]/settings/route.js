/**
 * @file src/app/api/admin/shipping-origins/[originId]/settings/route.js
 * @description دریافت و ثبت/ویرایش تنظیمات مستقل ارسال هر مبدأ در بای‌مانی (I18 / SHIP-ADMIN-B).
 * تفاوت null و 0 کاملاً حفظ می‌شود و هیچ مقدار پیش‌فرض پنهان یا تغییر `isActive` اعمال نمی‌شود.
 */

import {
    getShippingOriginSettingsWithByeMoney,
    upsertShippingOriginSettingsWithByeMoney,
} from '@/lib/byeMoneyShipping';
import { invalidBody, requireAdminJwt, respondByeMoneyResult } from '@/lib/admin/byeMoneyAdminRoute';

export async function GET(_request, { params }) {
    const auth = await requireAdminJwt();
    if (auth.response) return auth.response;

    const { originId } = await params;
    return respondByeMoneyResult(await getShippingOriginSettingsWithByeMoney({
        jwt: auth.jwt,
        originId,
    }));
}

export async function PUT(request, { params }) {
    const auth = await requireAdminJwt();
    if (auth.response) return auth.response;

    let body;
    try {
        body = await request.json();
    } catch {
        return invalidBody();
    }

    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return invalidBody();
    }

    const { originId } = await params;
    return respondByeMoneyResult(await upsertShippingOriginSettingsWithByeMoney({
        jwt: auth.jwt,
        originId,
        payload: body,
    }));
}
