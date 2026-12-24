import { getServerSession } from 'next-auth/next';
import { NextResponse } from 'next/server';
import { authOptions } from '@/lib/auth';
import { getStrapiBaseUrl } from '@/lib/api';
import { recoverPaidOrderDelivery } from '@/lib/orderDeliveryRecovery';

const STRAPI_API_URL = getStrapiBaseUrl();

/**
 * POST /api/admin/orders/[id]/recover-delivery
 * پروکسی سمت سرور و صرفاً برای ادمین جهت فراخوانی قرارداد recover-delivery استرپی.
 * توکن سیستمی STRAPI_API_TOKEN هرگز استفاده یا به مرورگر ارسال نمی‌شود.
 */
export async function POST(_request, { params }) {
    const session = await getServerSession(authOptions);

    if (!session?.user?.jwt || session.user.role?.type !== 'administrator') {
        return NextResponse.json(
            {
                success: false,
                code: 'UNAUTHORIZED',
                error: 'بازیابی تحویل سفارش فقط برای ادمین مجاز است.',
            },
            { status: 401 }
        );
    }

    const { id } = await params;
    const normalizedId = id ? String(id).trim() : '';
    if (!normalizedId) {
        return NextResponse.json(
            {
                success: false,
                code: 'INVALID_ORDER_ID',
                error: 'شناسهٔ سفارش الزامی است.',
            },
            { status: 400 }
        );
    }

    const result = await recoverPaidOrderDelivery(normalizedId, {
        authToken: session.user.jwt,
        baseUrl: STRAPI_API_URL,
    });

    if (!result.ok) {
        return NextResponse.json(
            {
                success: false,
                code: result.code,
                error: result.error,
            },
            { status: result.status }
        );
    }

    return NextResponse.json(result.data, { status: 200 });
}
