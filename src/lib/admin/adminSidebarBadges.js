import { adminFetch } from './adminFetch';
import { getGatewayReviews } from './gatewayReviewsApi';
import { getByeMoneyAdminOrders } from './byeMoneyAdminOrders';
import { listNoorWithdrawalsWithByeMoney } from '../byeMoneyNoorWithdrawals';

/**
 * واکشی شمارندهٔ موارد بررسی‌نشده برای نشانگرهای کنار تب‌های سایدبار ادمین.
 * تنها بخش‌های نیازمند اقدام یا بررسی ادمین شمرده می‌شوند.
 * خطا یا عدم دسترسی هر بخش به‌صورت ایمن به 0 تبدیل می‌شود تا سایر نشانگرها مختل نشوند.
 *
 * @param {string} jwt
 * @param {{ isAdmin?: boolean, permissions?: string[] }} options
 * @returns {Promise<Record<string, number>>}
 */
export async function getAdminSidebarBadgeCounts(
    jwt,
    { isAdmin = true, permissions = null } = {}
) {
    const counts = {
        '/admin/orders': 0,
        '/admin/gateway-reviews': 0,
        '/admin/orders/legacy': 0,
        '/admin/noor-withdrawals': 0,
        '/admin/contact-messages': 0,
        '/admin/comments': 0,
    };

    if (!jwt) return counts;

    const hasPermList = Array.isArray(permissions);
    const canGatewayReview = hasPermList ? permissions.includes('TopUp.Review') : isAdmin;
    const canNoorWithdraw = isAdmin && (hasPermList ? permissions.includes('Noor.Withdraw') : true);

    const tasks = [];

    if (canGatewayReview) {
        tasks.push(
            getGatewayReviews(jwt, { page: 1, pageSize: 1, status: 'open', excludeReasonCode: 'NO_CALLBACK' })
                .then((res) => {
                    counts['/admin/gateway-reviews'] = Math.max(0, Number(res?.pagination?.total) || 0);
                })
                .catch(() => {})
        );
    }

    if (isAdmin) {
        tasks.push(
            getByeMoneyAdminOrders(jwt, { tab: 'action', start: 0, limit: 1 })
                .then((res) => {
                    if (res && !res.forbidden && typeof res.total === 'number') {
                        counts['/admin/orders'] = Math.max(0, res.total);
                    }
                })
                .catch(() => {})
        );

        tasks.push(
            adminFetch('/api/orders?filters[orderStatus][$eq]=pending&pagination[page]=1&pagination[pageSize]=1', jwt)
                .then((res) => {
                    counts['/admin/orders/legacy'] = Math.max(0, Number(res?.meta?.pagination?.total) || 0);
                })
                .catch(() => {})
        );

        tasks.push(
            adminFetch('/api/contact-messages?status=draft&filters[isRead][$eq]=false&pagination[page]=1&pagination[pageSize]=1', jwt)
                .then((res) => {
                    counts['/admin/contact-messages'] = Math.max(0, Number(res?.meta?.pagination?.total) || 0);
                })
                .catch(() => {})
        );

        tasks.push(
            adminFetch('/api/comments?filters[isApproved][$eq]=false&pagination[page]=1&pagination[pageSize]=1', jwt)
                .then((res) => {
                    counts['/admin/comments'] = Math.max(0, Number(res?.meta?.pagination?.total) || 0);
                })
                .catch(() => {})
        );
    }

    if (canNoorWithdraw) {
        tasks.push(
            listNoorWithdrawalsWithByeMoney({ jwt, status: 'PendingPayment', limit: 200 })
                .then((res) => {
                    if (res?.success && Array.isArray(res.data)) {
                        counts['/admin/noor-withdrawals'] = res.data.length;
                    }
                })
                .catch(() => {})
        );
    }

    await Promise.allSettled(tasks);
    return counts;
}
