/**
 * @file src/app/api/admin/shipping-regions/[regionId]/operators/[userId]/route.js
 * @description حذف انتساب مسئول از منطقهٔ ارسال در بای‌مانی (REGION-04).
 */

import { removeShippingRegionOperatorWithByeMoney } from '@/lib/byeMoneyShipping';
import { requireAdminJwt, respondByeMoneyResult } from '@/lib/admin/byeMoneyAdminRoute';

export async function DELETE(_request, { params }) {
    const auth = await requireAdminJwt();
    if (auth.response) return auth.response;

    const { regionId, userId } = await params;
    return respondByeMoneyResult(await removeShippingRegionOperatorWithByeMoney({
        jwt: auth.jwt,
        regionId,
        userId,
    }));
}
