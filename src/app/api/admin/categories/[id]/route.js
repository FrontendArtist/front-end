/**
 * @file src/app/api/admin/categories/[id]/route.js
 * @description API Route for fetching (GET), updating (PUT), and deleting (DELETE) a category
 */

import { getServerSession } from 'next-auth/next';
import { NextResponse } from 'next/server';
import { authOptions, isUserAdmin } from '@/lib/auth';
import { getStrapiBaseUrl } from '@/lib/api';
import {
    CATEGORY_POPULATE_QUERY,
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

export async function GET(request, { params }) {
    const { authorized, jwt } = await checkAdmin();
    if (!authorized) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    if (!id) {
        return NextResponse.json({ error: 'Category ID required' }, { status: 400 });
    }

    try {
        const res = await fetch(
            `${STRAPI_URL}/api/categories/${id}?${CATEGORY_POPULATE_QUERY}&status=draft`,
            {
                headers: {
                    Authorization: `Bearer ${jwt}`,
                    'Content-Type': 'application/json',
                },
                cache: 'no-store',
            }
        );

        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            return NextResponse.json({ error: 'Not found' }, { status: res.status });
        }

        return NextResponse.json({
            category: normalizeAdminCategory(data.data),
            data: data.data,
        });
    } catch {
        return NextResponse.json({ error: 'Server error' }, { status: 500 });
    }
}

export async function PUT(request, { params }) {
    const { authorized, jwt } = await checkAdmin();
    if (!authorized) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    if (!id) {
        return NextResponse.json({ error: 'Category ID required' }, { status: 400 });
    }

    let body;
    try {
        body = await request.json();
    } catch {
        return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    const { documentId, name, slug, image, parent, isPublished, publishedAt } = body;
    const strapiId = documentId || id;

    const sanitizedData = {};
    if (name !== undefined) {
        if (typeof name !== 'string' || !name.trim()) {
            return NextResponse.json({ error: 'نام دسته‌بندی الزامی است' }, { status: 400 });
        }
        sanitizedData.name = name.trim();
    }
    if (slug !== undefined) {
        if (typeof slug !== 'string' || !slug.trim()) {
            return NextResponse.json({ error: 'اسلاگ دسته‌بندی الزامی است' }, { status: 400 });
        }
        sanitizedData.slug = slug.trim();
    }
    if (image !== undefined) {
        sanitizedData.image = image || null;
    }
    if (parent !== undefined) {
        if (parent && parent === strapiId) {
            return NextResponse.json({ error: 'دسته‌بندی نمی‌تواند والد خودش باشد' }, { status: 400 });
        }
        sanitizedData.parent = parent || null;
    }

    let publish = true;
    if (publishedAt !== undefined) {
        publish = publishedAt !== null && publishedAt !== false;
        sanitizedData.publishedAt = publish
            ? (typeof publishedAt === 'string' && publishedAt ? publishedAt : new Date().toISOString())
            : null;
    } else if (isPublished !== undefined) {
        publish = Boolean(isPublished);
        sanitizedData.publishedAt = publish ? new Date().toISOString() : null;
    }

    try {
        const updateRes = await fetch(
            `${STRAPI_URL}/api/categories/${strapiId}?status=${publish ? 'published' : 'draft'}&${CATEGORY_POPULATE_QUERY}`,
            {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${jwt}`,
                },
                cache: 'no-store',
                body: JSON.stringify({ data: sanitizedData }),
            }
        );

        const updateData = await updateRes.json().catch(() => ({}));

        if (!updateRes.ok) {
            return NextResponse.json(
                { error: updateData?.error?.message || 'خطا در بروزرسانی دسته‌بندی' },
                { status: updateRes.status }
            );
        }

        invalidateCategoriesCache();
        const category = normalizeAdminCategory(updateData.data);
        if (category) {
            category.publishedAt = publish ? (category.publishedAt || new Date().toISOString()) : null;
        }

        return NextResponse.json({ category, data: updateData.data }, { status: 200 });
    } catch {
        return NextResponse.json({ error: 'Server error' }, { status: 500 });
    }
}

export async function DELETE(request, { params }) {
    const { authorized, jwt } = await checkAdmin();
    if (!authorized) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    if (!id) {
        return NextResponse.json({ error: 'Category ID required' }, { status: 400 });
    }

    try {
        const res = await fetch(`${STRAPI_URL}/api/categories/${id}`, {
            method: 'DELETE',
            headers: {
                Authorization: `Bearer ${jwt}`,
            },
            cache: 'no-store',
        });

        if (!res.ok) {
            const data = await res.json().catch(() => ({}));
            return NextResponse.json(
                { error: data?.error?.message || 'خطا در حذف دسته‌بندی' },
                { status: res.status }
            );
        }

        invalidateCategoriesCache();
        return NextResponse.json({ success: true }, { status: 200 });
    } catch {
        return NextResponse.json({ error: 'Server error' }, { status: 500 });
    }
}
