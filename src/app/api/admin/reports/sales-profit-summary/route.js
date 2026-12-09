/**
 * @file src/app/api/admin/reports/sales-profit-summary/route.js
 * @description پروکسی سروری جمع سود فروش در بازهٔ UTC
 */

import { proxyByeMoneyReport } from '@/lib/admin/byeMoneyReportsProxy';

const ALLOWED_PARAMS = ['FromUtc', 'ToUtc', 'ScopeId'];

export async function GET(request) {
    return proxyByeMoneyReport(request, '/api/admin/reports/sales-profit-summary', ALLOWED_PARAMS);
}
