import {
  extractShippingRegions,
  getCatalogShippingOrigins,
  getProductsPaginated,
} from '../productsApi';
import { apiClient } from '../apiClient';

jest.mock('../apiClient', () => ({
  apiClient: jest.fn(),
}));

jest.mock('../byeMoneySync', () => ({
  BYEMONEY_API_URL: 'https://bm.example.test',
}));

jest.mock('../strapiUtils', () => ({
  formatStrapiProducts: jest.fn((res) => res?.data || []),
}));

describe('productsApi region support (REGION-03)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = jest.fn();
  });

  afterEach(() => {
    delete global.fetch;
  });

  it('deduplicates and sorts regions from catalog origins', () => {
    const regions = extractShippingRegions([
      { originId: 'ramsar', regionCode: 'north', regionDisplayName: 'شمال' },
      { originId: 'rasht', regionCode: 'north', regionDisplayName: 'شمال' },
      { originId: 'shiraz', regionCode: 'south', regionDisplayName: 'جنوب' },
      { originId: 'invalid', regionCode: '', regionDisplayName: '' },
    ]);

    expect(regions).toEqual([
      { code: 'south', label: 'جنوب' },
      { code: 'north', label: 'شمال' },
    ]);
  });

  it('returns empty array when ByeMoney catalog endpoint fails', async () => {
    global.fetch.mockResolvedValue({ ok: false, status: 503 });
    expect(await getCatalogShippingOrigins()).toEqual([]);

    global.fetch.mockRejectedValue(new Error('network down'));
    expect(await getCatalogShippingOrigins()).toEqual([]);
  });

  it('passes regionCode param to Strapi instead of shippingOrigin filter', async () => {
    apiClient.mockResolvedValue({
      data: [{ id: 1, title: 'روغن زرد شرق', shippingOrigin: { originId: 'mashhad', displayName: 'مشهد' } }],
      meta: { pagination: { page: 2, pageSize: 12, pageCount: 3, total: 30 } },
    });

    const result = await getProductsPaginated(2, 12, 'createdAt:desc', {
      regionCode: 'east',
    });

    expect(apiClient).toHaveBeenCalledTimes(1);
    const calledUrl = apiClient.mock.calls[0][0];
    expect(calledUrl).toContain('regionCode=east');
    expect(calledUrl).toContain('pagination%5Bpage%5D=2');
    expect(calledUrl).not.toContain('filters%5BshippingOrigin%5D');
    expect(result.data[0].shippingOrigin.displayName).toBe('مشهد');
  });

  it('rethrows API_ERROR_503 when throwOnError is true so API routes do not mask Strapi unavailability', async () => {
    apiClient.mockRejectedValue(new Error('API_ERROR_503'));

    await expect(
      getProductsPaginated(1, 12, 'createdAt:desc', { regionCode: 'east', throwOnError: true }),
    ).rejects.toThrow('API_ERROR_503');
  });
});
