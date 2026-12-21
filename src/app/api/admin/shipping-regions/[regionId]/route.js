/**
 * @file src/app/api/admin/shipping-regions/[regionId]/route.js
 * @description ویرایش عنوان یا وضعیت منطقهٔ ارسال در بای‌مانی (I18 / SHIP-ADMIN-A).
 * فقط فیلدهای مجاز (`displayName`، `isActive`) ارسال می‌شوند.
 */

import { updateShippingRegionWithByeMoney } from '@/lib/byeMoneyShipping';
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

    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return invalidBody();
    }

    const payload = {};
    if (body.displayName !== undefined) {
        if (typeof body.displayName !== 'string') return invalidBody();
        payload.displayName = body.displayName;
    }
    if (body.isActive !== undefined) {
        if (typeof body.isActive !== 'boolean') return invalidBody();
        payload.isActive = body.isActive;
    }

    if (payload.displayName === undefined && payload.isActive === undefined) {
        return invalidBody();
    }

    const { regionId } = await params;
    return respondByeMoneyResult(await updateShippingRegionWithByeMoney({
        jwt: auth.jwt,
        regionId,
        payload,
    }));
}
