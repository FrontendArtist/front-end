/**
 * @file src/app/api/admin/shipping-origins/[originId]/route.js
 * @description دریافت جزئیات کامل و ویرایش عنوان نمایشی/منطقهٔ مبدأ ارسال در بای‌مانی (I18 / SHIP-ADMIN-A/B).
 */

import {
    getShippingOriginWithByeMoney,
    updateShippingOriginWithByeMoney,
} from '@/lib/byeMoneyShipping';
import { invalidBody, requireAdminJwt, respondByeMoneyResult } from '@/lib/admin/byeMoneyAdminRoute';

export async function GET(_request, { params }) {
    const auth = await requireAdminJwt();
    if (auth.response) return auth.response;

    const { originId } = await params;
    return respondByeMoneyResult(await getShippingOriginWithByeMoney({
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

    const payload = {};
    if (body.displayName !== undefined) {
        if (typeof body.displayName !== 'string') return invalidBody();
        payload.displayName = body.displayName;
    }
    if (body.regionId !== undefined) {
        if (typeof body.regionId !== 'string') return invalidBody();
        payload.regionId = body.regionId;
    }

    if (payload.displayName === undefined && payload.regionId === undefined) {
        return invalidBody();
    }

    const { originId } = await params;
    return respondByeMoneyResult(await updateShippingOriginWithByeMoney({
        jwt: auth.jwt,
        originId,
        payload,
    }));
}
