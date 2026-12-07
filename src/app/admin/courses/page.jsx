/**
 * @file src/app/admin/courses/page.jsx
 * @description صفحه لیست دوره‌ها در پنل ادمین – Server Component
 */

import { getServerSession } from 'next-auth/next';
import { BookOpen, Plus } from 'lucide-react';
import { authOptions } from '@/lib/auth';
import { getAdminCoursesAll } from '@/lib/admin/adminCoursesApi';
import CoursesTable from '@/components/admin/Courses/CoursesTable';
import AdminPage from '@/components/admin/Shared/AdminPage';
import AdminPageHeader from '@/components/admin/Shared/AdminPageHeader';
import AdminButton from '@/components/admin/Shared/AdminButton';
import { AdminErrorState } from '@/components/admin/Shared/AdminStates';

export const metadata = {
    title: 'مدیریت دوره‌ها',
    description: 'مدیریت دوره‌های آموزشی سایت',
    robots: { index: false, follow: false },
};

export default async function AdminCoursesPage() {
    const session = await getServerSession(authOptions);
    const jwt = session?.user?.jwt;

    const { courses, meta, error } = await getAdminCoursesAll(jwt, { page: 1, pageSize: 50 });

    const countText = meta?.pagination
        ? `${new Intl.NumberFormat('fa-IR').format(meta.pagination.total)} دوره`
        : undefined;

    return (
        <AdminPage variant="list">
            <AdminPageHeader
                icon={BookOpen}
                title="مدیریت دوره‌ها"
                count={countText}
                actions={
                    <AdminButton variant="primary" href="/admin/courses/new" icon={Plus}>
                        دوره جدید
                    </AdminButton>
                }
            />

            {error && (
                <AdminErrorState message="اتصال به سرور ناموفق بود. لطفاً مطمئن شوید Strapi در حال اجراست." />
            )}

            {!error && <CoursesTable initialCourses={courses} initialMeta={meta} />}
        </AdminPage>
    );
}
