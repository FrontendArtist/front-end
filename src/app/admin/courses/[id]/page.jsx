/**
 * @file src/app/admin/courses/[id]/page.jsx
 * @description صفحه ویرایش دوره – Server Component
 */

import { getServerSession } from 'next-auth/next';
import { BookOpen } from 'lucide-react';
import { authOptions } from '@/lib/auth';
import { getAdminCourseById } from '@/lib/admin/adminCoursesApi';
import CourseForm from '@/components/admin/Courses/CourseForm';
import { notFound } from 'next/navigation';
import AdminPage from '@/components/admin/Shared/AdminPage';
import AdminPageHeader from '@/components/admin/Shared/AdminPageHeader';
import AdminBadge from '@/components/admin/Shared/AdminBadge';

export const metadata = {
    title: 'ویرایش دوره',
    robots: { index: false, follow: false },
};

export default async function EditCoursePage({ params }) {
    const { id } = await params;
    const session = await getServerSession(authOptions);
    const jwt = session?.user?.jwt;

    const { course, error } = await getAdminCourseById(id, jwt);

    if (error || !course) {
        return notFound();
    }

    return (
        <AdminPage variant="form">
            <AdminPageHeader
                icon={BookOpen}
                title={`ویرایش: ${course.title}`}
                backHref="/admin/courses"
                backLabel="بازگشت به لیست"
                actions={
                    <AdminBadge variant={course.publishedAt ? 'published' : 'draft'}>
                        {course.publishedAt ? 'منتشر شده' : 'پیش‌نویس'}
                    </AdminBadge>
                }
            />

            <CourseForm course={course} />
        </AdminPage>
    );
}
