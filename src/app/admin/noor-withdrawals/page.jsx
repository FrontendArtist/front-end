/**
 * @file src/app/admin/noor-withdrawals/page.jsx
 * @description خروج نور کاربران توسط ادمین (I11-W، D09)
 *
 * گارد ورود: Noor.Withdraw در ROUTE_PERMISSIONS؛ اقدام‌ها هم با <Can> محافظت می‌شوند.
 */

import { Banknote } from 'lucide-react';
import NoorWithdrawalsList from '@/components/admin/NoorWithdrawals/NoorWithdrawalsList';
import AdminPage from '@/components/admin/Shared/AdminPage';
import AdminPageHeader from '@/components/admin/Shared/AdminPageHeader';

export const metadata = {
    title: 'خروج نور',
    robots: { index: false, follow: false },
};

export default function AdminNoorWithdrawalsPage() {
    return (
        <AdminPage variant="list">
            <AdminPageHeader
                icon={Banknote}
                title="خروج نور کاربران"
            />
            <NoorWithdrawalsList />
        </AdminPage>
    );
}
