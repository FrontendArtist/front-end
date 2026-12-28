/**
 * @file src/app/api/admin/shipping-regions/route.js
 * @description فهرست و ایجاد مناطق ارسال در بای‌مانی (I18 / REGION-CREATE)؛ JWT فقط از نشست سروری خوانده می‌شود.
 */

import {
    createShippingRegionWithByeMoney,
    listShippingRegionsWithByeMoney,
} from '@/lib/byeMoneyShipping';
import { invalidBody, requireAdminJwt, respondByeMoneyResult } from '@/lib/admin/byeMoneyAdminRoute';

export async function GET() {
    const auth = await requireAdminJwt();
    if (auth.response) return auth.response;

    return respondByeMoneyResult(await listShippingRegionsWithByeMoney({ jwt: auth.jwt }));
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
        || typeof body.code !== 'string'
        || typeof body.displayName !== 'string'
    ) {
        return invalidBody();
    }

    if (body.isActive !== undefined && typeof body.isActive !== 'boolean') {
        return invalidBody();
    }

    return respondByeMoneyResult(await createShippingRegionWithByeMoney({
        jwt: auth.jwt,
        payload: {
            code: body.code,
            displayName: body.displayName,
            isActive: body.isActive ?? false,
        },
    }));
}
