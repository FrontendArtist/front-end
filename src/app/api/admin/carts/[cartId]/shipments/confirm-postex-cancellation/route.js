import { getServerSession } from 'next-auth/next';
import { NextResponse } from 'next/server';
import { authOptions } from '@/lib/auth';
import { BYEMONEY_API_URL } from '@/lib/byeMoneySync';

export async function POST(request, { params }) {
    const session = await getServerSession(authOptions);
    if (!session?.user?.jwt || session.user.role?.type !== 'administrator') {
        return NextResponse.json({ error: 'دسترسی غیرمجاز' }, { status: 401 });
    }
    const { cartId } = await params;
    const body = await request.json().catch(() => null);
    if (!cartId || !body) {
        return NextResponse.json({ error: 'درخواست نامعتبر است.' }, { status: 400 });
    }
    try {
        const response = await fetch(
            `${BYEMONEY_API_URL}/api/admin/carts/${encodeURIComponent(cartId)}/shipments/confirm-postex-cancellation`,
            {
                method: 'POST',
                headers: { Authorization: `Bearer ${session.user.jwt}`, 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
                cache: 'no-store',
            }
        );
        if (response.status === 204) return new NextResponse(null, { status: 204 });
        const data = await response.json().catch(() => null);
        const error = response.status < 500 && typeof data?.errors?.[0] === 'string'
            ? data.errors[0] : 'لغو قطعی هنوز از پستکس تأیید نشد.';
        return NextResponse.json({ error }, { status: response.status });
    } catch {
        return NextResponse.json({ error: 'خطا در برقراری ارتباط با سامانه مالی.' }, { status: 502 });
    }
}