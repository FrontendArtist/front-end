import { getUsers, getUserDetails } from '../adminUsersApi';
import { adminFetch } from '../adminFetch';
import { getBatchBalancesWithByeMoney, getAdminCourseOrders } from '@/lib/byeMoneyApi';

jest.mock('../adminFetch', () => ({ adminFetch: jest.fn() }));
jest.mock('@/lib/byeMoneyApi', () => ({
  getBatchBalancesWithByeMoney: jest.fn(),
  getAdminCourseOrders: jest.fn(),
}));

const strapiUser = { id: 5, documentId: 'doc-5', username: 'u5', light: 999, giftBalance: 7, createdAt: '2026-01-01' };

beforeEach(() => {
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  adminFetch.mockImplementation(async (endpoint) => {
    if (endpoint.startsWith('/api/users/count')) return 1;
    if (endpoint.startsWith('/api/orders')) return { data: [] };
    if (endpoint.startsWith('/api/comments')) return { data: [] };
    if (endpoint.startsWith('/api/users/5')) return strapiUser;
    return [strapiUser];
  });
  getAdminCourseOrders.mockResolvedValue({ success: true, data: { items: [], totalCount: 0 } });
});

afterEach(() => jest.restoreAllMocks());

describe('adminUsersApi — موجودی فقط از بای‌مانی', () => {
  it.each([403, 500])('شکست batch-balances (%i) موجودی را نامشخص می‌کند، نه ۰ یا مقدار استرپی', async (status) => {
    getBatchBalancesWithByeMoney.mockResolvedValue({ success: false, status, error: 'x' });

    const { users } = await getUsers('jwt');

    expect(users[0].noorBalance).toBeNull();
    expect(users[0].giftBalance).toBeNull();
    expect(users[0].balanceUnavailable).toBe(true);
    expect(users[0]).not.toHaveProperty('light');
  });

  it('موفقیت batch-balances عدد بای‌مانی را برمی‌گرداند', async () => {
    getBatchBalancesWithByeMoney.mockResolvedValue({ success: true, balances: { 'doc-5': 40 }, giftBalances: { 'doc-5': 10 } });

    const { users } = await getUsers('jwt');

    expect(users[0]).toMatchObject({ noorBalance: 40, giftBalance: 10, balanceUnavailable: false });
  });

  it('جزئیات کاربر در شکست استعلام سفارش‌های بای‌مانی خطا برمی‌گرداند', async () => {
    getAdminCourseOrders.mockResolvedValue({ success: false, status: 403, error: 'دسترسی غیرمجاز' });

    const { user } = await getUserDetails(5, 'jwt');

    expect(user).toMatchObject({
      documentId: 'doc-5',
      byeMoneyOrders: [],
      byeMoneyOrdersTotalCount: 0,
      byeMoneyOrdersError: 'دسترسی غیرمجاز',
    });
    expect(user).not.toHaveProperty('light');
  });
});
