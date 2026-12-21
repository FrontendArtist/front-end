/**
 * @file src/app/api/admin/shipping-origins/route.js
 * @description فهرست و ایجاد مبدأهای ارسال در بای‌مانی (I18 / SHIP-ADMIN-A).
 * در مرحلهٔ A ایجاد مبدأ صرفاً در وضعیت غیرفعال (`isActive: false`) و بدون `senderProfile` انجام می‌شود.
 */

import {
    createShippingOriginWithByeMoney,
    listShippingOriginsWithByeMoney,
} from '@/lib/byeMoneyShipping';
import { invalidBody, requireAdminJwt, respondByeMoneyResult } from '@/lib/admin/byeMoneyAdminRoute';

export async function GET(request) {
    const auth = await requireAdminJwt();
    if (auth.response) return auth.response;

    const params = new URL(request.url).searchParams;
    const regionId = params.get('regionId') || undefined;
    const isActiveParam = params.get('isActive');
    const isActive =
        isActiveParam === 'true'
            ? true
            : isActiveParam === 'false'
                ? false
                : undefined;

    return respondByeMoneyResult(await listShippingOriginsWithByeMoney({
        jwt: auth.jwt,
        regionId,
        isActive,
    }));
}

export async function POST(request) {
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
        || typeof body.originId !== 'string'
        || typeof body.displayName !== 'string'
        || typeof body.regionId !== 'string'
    ) {
        return invalidBody();
    }

    // فقط فیلدهای مجاز مرحلهٔ A ارسال می‌شوند؛ isActive در سرور روی false قفل می‌شود و senderProfile عبور داده نمی‌شود.
    return respondByeMoneyResult(await createShippingOriginWithByeMoney({
        jwt: auth.jwt,
        payload: {
            originId: body.originId,
            displayName: body.displayName,
            regionId: body.regionId,
        },
    }));
}
