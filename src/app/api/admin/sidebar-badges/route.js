import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions, isUserAdmin } from '@/lib/auth';
import { getAdminCurrentUserPermissions } from '@/lib/byeMoneyApi';
import { getAdminSidebarBadgeCounts } from '@/lib/admin/adminSidebarBadges';

export async function GET() {
    const session = await getServerSession(authOptions);
    const jwt = session?.user?.jwt;

    if (!session?.user || !jwt) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const isAdmin = isUserAdmin(session.user);
    const permRes = await getAdminCurrentUserPermissions({ jwt }).catch(() => null);
    const permissions = permRes?.isLoaded && Array.isArray(permRes.permissions)
        ? permRes.permissions
        : null;

    const canAccessFinancial = Array.isArray(permissions) && permissions.includes('TopUp.Review');
    if (!isAdmin && !canAccessFinancial) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const counts = await getAdminSidebarBadgeCounts(jwt, { isAdmin, permissions });
    return NextResponse.json({ counts }, { headers: { 'Cache-Control': 'no-store' } });
}
