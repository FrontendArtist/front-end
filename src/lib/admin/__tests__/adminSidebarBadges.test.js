/** @jest-environment node */
jest.mock('../adminFetch', () => ({ adminFetch: jest.fn() }));
jest.mock('../gatewayReviewsApi', () => ({ getGatewayReviews: jest.fn() }));
jest.mock('../byeMoneyAdminOrders', () => ({ getByeMoneyAdminOrders: jest.fn() }));
jest.mock('../../byeMoneyNoorWithdrawals', () => ({ listNoorWithdrawalsWithByeMoney: jest.fn() }));

import { getGatewayReviews } from '../gatewayReviewsApi';
import { getAdminSidebarBadgeCounts } from '../adminSidebarBadges';

describe('getAdminSidebarBadgeCounts', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    it('excludes NO_CALLBACK from open gateway review badge count', async () => {
        getGatewayReviews.mockResolvedValue({ data: [], pagination: { total: 3 } });

        const counts = await getAdminSidebarBadgeCounts('staff-jwt', {
            isAdmin: false,
            permissions: ['TopUp.Review'],
        });

        expect(getGatewayReviews).toHaveBeenCalledWith('staff-jwt', {
            page: 1,
            pageSize: 1,
            status: 'open',
            excludeReasonCode: 'NO_CALLBACK',
        });
        expect(counts['/admin/gateway-reviews']).toBe(3);
    });
});
