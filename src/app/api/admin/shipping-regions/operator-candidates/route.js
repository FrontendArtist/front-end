/**
 * @file src/app/api/admin/shipping-regions/operator-candidates/route.js
 * @description جستجوی کاربران فعال بای‌مانی برای انتساب به‌عنوان مسئول منطقهٔ ارسال (REGION-04).
 */

import { listShippingRegionOperatorCandidatesWithByeMoney } from '@/lib/byeMoneyShipping';
import { requireAdminJwt, respondByeMoneyResult } from '@/lib/admin/byeMoneyAdminRoute';

export async function GET(request) {
    const auth = await requireAdminJwt();
    if (auth.response) return auth.response;

    const search = request?.nextUrl?.searchParams?.get('search') ?? '';
    return respondByeMoneyResult(await listShippingRegionOperatorCandidatesWithByeMoney({
        jwt: auth.jwt,
        search,
    }));
}
