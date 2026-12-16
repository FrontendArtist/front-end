import { getServerSession } from 'next-auth/next';
import { NextResponse } from 'next/server';
import { authOptions } from '@/lib/auth';
import { BYEMONEY_API_URL } from '@/lib/byeMoneySync';

export async function PUT(request, { params }) {
    const session = await getServerSession(authOptions);
    if (!session?.user?.jwt || session.user.role?.type !== 'administrator') {
        return NextResponse.json({ error: 'دسترسی غیرمجاز' }, { status: 401 });
    }

    const { cartId } = await params;
    const body = await request.json().catch(() => null);
    if (!cartId || typeof body?.actualCarrierCostInToman !== 'number') {
        return NextResponse.json({ error: 'شناسهٔ سبد یا هزینهٔ پست نامعتبر است.' }, { status: 400 });
    }

    try {
        const response = await fetch(
            `${BYEMONEY_API_URL}/api/admin/carts/${encodeURIComponent(cartId)}/manual-carrier-cost`,
            {
                method: 'PUT',
                headers: {
                    Authorization: `Bearer ${session.user.jwt}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ actualCarrierCostInToman: body.actualCarrierCostInToman }),
                cache: 'no-store',
            }
        );

        if (response.status === 204) {
            return new NextResponse(null, { status: 204 });
        }

        const data = await response.json().catch(() => null);
        const description = data?.errors?.[0];
        const error = response.status < 500 && typeof description === 'string'
            ? description
            : 'ثبت هزینهٔ پست ناموفق بود.';
        return NextResponse.json({ error }, { status: response.status });
    } catch {
        return NextResponse.json({ error: 'خطا در برقراری ارتباط با سامانه مالی.' }, { status: 502 });
    }
}
