/**
 * @file src/app/api/admin/ledger/transactions/route.js
 * @description پروکسی سروری گردش دفترکل ادمین (BND-07)؛ JWT فقط از نشست سروری.
 * بدنهٔ JSON و کد وضعیت بای‌مانی بدون بازنویسی برمی‌گردد.
 */

import { NextResponse } from 'next/server';
import { BYEMONEY_API_URL } from '@/lib/byeMoneySync';
import { requireAdminJwt } from '@/lib/admin/byeMoneyAdminRoute';

const FORWARDED_PARAMS = ['userExternalId', 'type', 'direction', 'fromUtc', 'toUtc', 'page', 'pageSize'];

export async function GET(request) {
    const auth = await requireAdminJwt();
    if (auth.response) return auth.response;

    const incoming = new URL(request.url).searchParams;
    const params = new URLSearchParams();
    for (const key of FORWARDED_PARAMS) {
        const value = incoming.get(key);
        if (value) params.set(key, value);
    }

    const query = params.toString();
    const endpoint = `${BYEMONEY_API_URL}/api/admin/ledger/transactions${query ? `?${query}` : ''}`;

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
                        : 'خطا در دریافت گردش نور از سامانه مالی.',
                };
            }
        }

        return NextResponse.json(body, { status: upstream.status });
    } catch (err) {
        console.error('[admin ledger transactions]:', err);
        return NextResponse.json(
            { error: 'خطا در برقراری ارتباط با سامانه مالی.' },
            { status: 502 },
        );
    }
}
