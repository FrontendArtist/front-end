/**
 * @file src/app/api/admin/shipping-regions/route.js
 * @description فهرست مناطق ارسال از بای‌مانی (I18 / SHIP-ADMIN-A)؛ JWT فقط از نشست سروری خوانده می‌شود.
 */

import { listShippingRegionsWithByeMoney } from '@/lib/byeMoneyShipping';
import { requireAdminJwt, respondByeMoneyResult } from '@/lib/admin/byeMoneyAdminRoute';

export async function GET() {
    const auth = await requireAdminJwt();
    if (auth.response) return auth.response;

    return respondByeMoneyResult(await listShippingRegionsWithByeMoney({ jwt: auth.jwt }));
}
