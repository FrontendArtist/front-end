/**
 * @file src/app/api/admin/geography/provinces/route.js
 * @description دریافت فهرست استان‌ها از بای‌مانی (I20 / SHIP-ADMIN-CITY).
 */

import { listGeographyProvincesWithByeMoney } from '@/lib/byeMoneyShipping';
import { requireAdminJwt, respondByeMoneyResult } from '@/lib/admin/byeMoneyAdminRoute';

export async function GET() {
    const auth = await requireAdminJwt();
    if (auth.response) return auth.response;

    return respondByeMoneyResult(await listGeographyProvincesWithByeMoney({
        jwt: auth.jwt,
    }));
}
