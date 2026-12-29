/**
 * @file src/app/api/admin/shipping-regions/[regionId]/operators/route.js
 * @description فهرست و انتساب مسئولان منطقهٔ ارسال در بای‌مانی (REGION-04).
 */

import {
    assignShippingRegionOperatorWithByeMoney,
    listShippingRegionOperatorsWithByeMoney,
} from '@/lib/byeMoneyShipping';
import { invalidBody, requireAdminJwt, respondByeMoneyResult } from '@/lib/admin/byeMoneyAdminRoute';

export async function GET(_request, { params }) {
    const auth = await requireAdminJwt();
    if (auth.response) return auth.response;

    const { regionId } = await params;
    return respondByeMoneyResult(await listShippingRegionOperatorsWithByeMoney({
        jwt: auth.jwt,
        regionId,
    }));
}

export async function POST(request, { params }) {
    const auth = await requireAdminJwt();
    if (auth.response) return auth.response;

    let body;
    try {
        body = await request.json();
    } catch {
        return invalidBody();
    }

    if (!body || typeof body !== 'object' || Array.isArray(body) || typeof body.userId !== 'string') {
        return invalidBody();
    }

    const { regionId } = await params;
    return respondByeMoneyResult(await assignShippingRegionOperatorWithByeMoney({
        jwt: auth.jwt,
        regionId,
        userId: body.userId,
    }));
}
