/**
 * @file src/app/api/admin/shipping-origins/[originId]/sender-profile/route.js
 * @description به‌روزرسانی یا پاک‌سازی اطلاعات فرستندهٔ مبدأ ارسال در بای‌مانی (I18 / SHIP-ADMIN-B).
 * وضعیت `isActive` عبور داده نمی‌شود و تصمیم نهایی دربارهٔ مبدأ فعال/پروفایل نمونه با ByeMoney است.
 */

import { updateShippingOriginSenderProfileWithByeMoney } from '@/lib/byeMoneyShipping';
import { invalidBody, requireAdminJwt, respondByeMoneyResult } from '@/lib/admin/byeMoneyAdminRoute';

export async function PUT(request, { params }) {
    const auth = await requireAdminJwt();
    if (auth.response) return auth.response;

    let body;
    try {
        body = await request.json();
    } catch {
        return invalidBody();
    }

    if (
        !body
        || typeof body !== 'object'
        || Array.isArray(body)
        || !Object.prototype.hasOwnProperty.call(body, 'senderProfile')
    ) {
        return invalidBody();
    }

    const { originId } = await params;
    return respondByeMoneyResult(await updateShippingOriginSenderProfileWithByeMoney({
        jwt: auth.jwt,
        originId,
        senderProfile: body.senderProfile,
    }));
}
