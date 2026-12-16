/**
 * @file src/app/api/admin/categories/route.js
 * @description API Route for listing (GET) and creating (POST) product categories
 */

import { getServerSession } from 'next-auth/next';
import { NextResponse } from 'next/server';
import { authOptions, isUserAdmin } from '@/lib/auth';
import { getStrapiBaseUrl } from '@/lib/api';
import {
    CATEGORY_POPULATE_QUERY,
    getAdminCategoriesList,
    normalizeAdminCategory,
} from '@/lib/admin/adminCategoriesApi';
import { invalidateCategoriesCache } from '@/lib/revalidateCache';

const STRAPI_URL = getStrapiBaseUrl();

async function checkAdmin() {
    const session = await getServerSession(authOptions);
    if (!session?.user?.jwt || !isUserAdmin(session.user)) {
        return { authorized: false, jwt: null };
    }
    return { authorized: true, jwt: session.user.jwt };
}

export async function GET() {
    const { authorized, jwt } = await checkAdmin();
    if (!authorized) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const { categories, error } = await getAdminCategoriesList(jwt);
        if (error) {
            return NextResponse.json({ error: 'خطا در دریافت دسته‌بندی‌ها' }, { status: 500 });
        }
        return NextResponse.json({ categories });
    } catch {
        return NextResponse.json({ error: 'Server error' }, { status: 500 });
    }
}

export async function POST(request) {
    const { authorized, jwt } = await checkAdmin();
    if (!authorized) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    let body;
    try {
        body = await request.json();
    } catch {
        return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    const { name, slug, image, parent, isPublished } = body;

    if (!name || typeof name !== 'string' || !name.trim()) {
        return NextResponse.json({ error: 'نام دسته‌بندی الزامی است' }, { status: 400 });
    }
    if (!slug || typeof slug !== 'string' || !slug.trim()) {
        return NextResponse.json({ error: 'اسلاگ دسته‌بندی الزامی است' }, { status: 400 });
    }

    const publish = isPublished !== false;
    const strapiPayload = {
        data: {
            name: name.trim(),
            slug: slug.trim(),
            ...(image !== undefined ? { image: image || null } : {}),
            ...(parent !== undefined ? { parent: parent || null } : {}),
        },
    };

    try {
        const res = await fetch(
            `${STRAPI_URL}/api/categories?status=${publish ? 'published' : 'draft'}&${CATEGORY_POPULATE_QUERY}`,
            {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${jwt}`,
                },
                cache: 'no-store',
                body: JSON.stringify(strapiPayload),
            }
        );

        const data = await res.json().catch(() => ({}));

        if (!res.ok) {
            return NextResponse.json(
                { error: data?.error?.message || 'خطا در ثبت دسته‌بندی در Strapi' },
                { status: res.status }
            );
        }

        invalidateCategoriesCache();
        const category = normalizeAdminCategory(data.data);
        if (category && publish && !category.publishedAt) {
            category.publishedAt = new Date().toISOString();
        }

        return NextResponse.json({ category, data: data.data }, { status: 201 });
    } catch {
        return NextResponse.json({ error: 'Server error' }, { status: 500 });
    }
}
