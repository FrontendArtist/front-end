import { getGatewayReviewAccess } from '@/lib/admin/gatewayReviewAccess';
import { isUserAdmin } from '@/lib/auth';
import AdminSidebar from '@/components/admin/Sidebar/AdminSidebar';
import AdminForbidden from '@/components/admin/Shared/AdminForbidden';
import { PermissionsProvider } from '@/context/PermissionsContext';
import { getAdminCurrentUserPermissions } from '@/lib/byeMoneyApi';
import styles from '@/app/admin/admin.module.scss';

export default async function FinancialReviewLayout({ children }) {
    const { session, status } = await getGatewayReviewAccess();
    if (status !== 200) {
        return (
            <div className={styles.dashboard}>
                <main className={styles.dashboard__main}>
                    <AdminForbidden description="برای مشاهده پرونده‌ها، ورود و مجوز رسیدگی سامانه مالی لازم است." />
                </main>
            </div>
        );
    }

    const permissionsData = await getAdminCurrentUserPermissions({ jwt: session.user.jwt });

    return (
        <PermissionsProvider
            initialPermissions={permissionsData.permissions}
            initialRoles={permissionsData.roles}
            isLoaded={permissionsData.isLoaded}
        >
            <div className={styles.dashboard}>
                <AdminSidebar user={session.user} financialOnly={!isUserAdmin(session.user)} />
                <main className={styles.dashboard__main}>{children}</main>
            </div>
        </PermissionsProvider>
    );
}
