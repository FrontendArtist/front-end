/**
 * @file src/lib/admin/byeMoneyReportsProxy.js
 * @description پروکسی سروری مشترک برای گزارش‌های مالی بای‌مانی (JWT فقط از نشست سروری).
 * وضعیت HTTP و بدنهٔ پاسخ بای‌مانی (از جمله ۴۰۱ و ۴۰۳ مجوز Reports.Financial.View) عیناً عبور داده می‌شود.
 */

import { NextResponse } from 'next/server';
import { BYEMONEY_API_URL } from '@/lib/byeMoneySync';
import { requireAdminJwt } from '@/lib/admin/byeMoneyAdminRoute';

const DEFAULT_SCOPE_ID = 'TARHE_ELAHI';

function readParamCaseInsensitive(searchParams, key) {
    const direct = searchParams.get(key);
    if (direct !== null && direct !== '') return direct;
    const lower = key.toLowerCase();
    for (const [k, v] of searchParams.entries()) {
        if (k.toLowerCase() === lower && v !== '') return v;
    }
    return null;
}

/**
 * پروکسی GET به اندپوینت گزارش مالی بای‌مانی
 * @param {Request} request
 * @param {string} upstreamPath
 * @param {string[]} allowedParams
 */
export async function proxyByeMoneyReport(request, upstreamPath, allowedParams) {
    const auth = await requireAdminJwt();
    if (auth.response) return auth.response;

    const incoming = new URL(request.url).searchParams;
    const params = new URLSearchParams();

    for (const key of allowedParams) {
        const value = readParamCaseInsensitive(incoming, key);
        if (value !== null) {
            params.set(key, value);
        }
    }

    if (!params.has('ScopeId')) {
        params.set('ScopeId', DEFAULT_SCOPE_ID);
    }

    const query = params.toString();
    const endpoint = `${BYEMONEY_API_URL}${upstreamPath}${query ? `?${query}` : ''}`;

    try {
        const upstream = await fetch(endpoint, {
            method: 'GET',
            headers: {
                Authorization: `Bearer ${auth.jwt}`,
                Accept: 'application/json',
            },
            cache: 'no-store',
        });

        const text = await upstream.text();
        let body = {};
        if (text) {
            try {
                body = JSON.parse(text);
            } catch {
                body = {
                    error: upstream.ok
                        ? 'پاسخ سامانه مالی نامعتبر بود.'
                        : 'خطا در دریافت گزارش مالی از سامانه بای‌مانی.',
                };
            }
        }

        return NextResponse.json(body, { status: upstream.status });
    } catch (err) {
        console.error(`[admin reports proxy ${upstreamPath}]:`, err);
        return NextResponse.json(
            { error: 'خطا در برقراری ارتباط با سامانه مالی.' },
            { status: 502 },
        );
    }
}
