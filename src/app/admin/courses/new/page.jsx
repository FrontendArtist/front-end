/**
 * @file src/app/admin/courses/new/page.jsx
 * @description صفحه ایجاد دوره جدید – Server Component
 */

import { getServerSession } from 'next-auth/next';
import { BookOpen } from 'lucide-react';
import { authOptions } from '@/lib/auth';
import CourseForm from '@/components/admin/Courses/CourseForm';
import AdminPage from '@/components/admin/Shared/AdminPage';
import AdminPageHeader from '@/components/admin/Shared/AdminPageHeader';

export const metadata = {
    title: 'دوره جدید',
    robots: { index: false, follow: false },
};

export default async function NewCoursePage() {
    await getServerSession(authOptions); // اطمینان از auth (layout.jsx مدیریت می‌کند)

    return (
        <AdminPage variant="form">
            <AdminPageHeader
                icon={BookOpen}
                title="ایجاد دوره جدید"
                subtitle="اطلاعات دوره را وارد کنید، سرفصل‌ها و جلسات را تعریف کنید."
                backHref="/admin/courses"
                backLabel="بازگشت به لیست"
            />

            <CourseForm />
        </AdminPage>
    );
}
