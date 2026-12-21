/**
 * @file src/app/api/admin/shipping-origins/[originId]/status/route.js
 * @description فعال یا غیرفعال کردن مبدأ ارسال در بای‌مانی (I18 / SHIP-ADMIN-A).
 */

import { setShippingOriginStatusWithByeMoney } from '@/lib/byeMoneyShipping';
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

    if (!body || typeof body !== 'object' || Array.isArray(body) || typeof body.isActive !== 'boolean') {
        return invalidBody();
    }

    const { originId } = await params;
    return respondByeMoneyResult(await setShippingOriginStatusWithByeMoney({
        jwt: auth.jwt,
        originId,
        isActive: body.isActive,
    }));
}
