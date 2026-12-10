/**
 * @file src/app/api/admin/reports/product-sales-lines/route.js
 * @description پروکسی سروری گزارش سود فروش به تفکیک کالا
 */

import { proxyByeMoneyReport } from '@/lib/admin/byeMoneyReportsProxy';

const ALLOWED_PARAMS = ['FromUtc', 'ToUtc', 'ScopeId', 'ExternalProductId', 'Search', 'Page', 'PageSize'];

export async function GET(request) {
    return proxyByeMoneyReport(request, '/api/admin/reports/product-sales-lines', ALLOWED_PARAMS);
}
