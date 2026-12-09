/**
 * @file src/app/api/admin/reports/physical-order-margins/route.js
 * @description پروکسی سروری گزارش سود سفارش‌های فیزیکی (قبل از ارسال)
 */

import { proxyByeMoneyReport } from '@/lib/admin/byeMoneyReportsProxy';

const ALLOWED_PARAMS = ['FromUtc', 'ToUtc', 'ScopeId', 'Page', 'PageSize'];

export async function GET(request) {
    return proxyByeMoneyReport(request, '/api/admin/reports/physical-order-margins', ALLOWED_PARAMS);
}
