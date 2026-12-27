/**
 * @file src/app/api/admin/geography/provinces/[provinceId]/cities/route.js
 * @description دریافت فهرست شهرهای یک استان از بای‌مانی (I20 / SHIP-ADMIN-CITY).
 */

import { listGeographyProvinceCitiesWithByeMoney } from '@/lib/byeMoneyShipping';
import { requireAdminJwt, respondByeMoneyResult } from '@/lib/admin/byeMoneyAdminRoute';

export async function GET(_request, { params }) {
    const auth = await requireAdminJwt();
    if (auth.response) return auth.response;

    const { provinceId } = await params;
    return respondByeMoneyResult(await listGeographyProvinceCitiesWithByeMoney({
        jwt: auth.jwt,
        provinceId,
    }));
}
