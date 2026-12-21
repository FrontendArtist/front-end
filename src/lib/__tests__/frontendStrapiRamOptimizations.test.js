/** @jest-environment node */

jest.mock('@/lib/apiClient', () => ({
    apiClient: jest.fn(),
}));

jest.mock('@/lib/admin/adminFetch', () => ({
    adminFetch: jest.fn(),
}));

import { apiClient } from '@/lib/apiClient';
import { adminFetch } from '@/lib/admin/adminFetch';
import { getComments } from '@/lib/commentsApi';
import { getArticleBySlug } from '@/lib/articlesApi';
import { fetchPublishedMapForItems } from '@/lib/admin/adminPublishedMap';
import { authOptions } from '@/lib/auth';

describe('Front-end Strapi RAM optimizations', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    test('getComments uses tag-based caching (comments) and pagination[pageSize]=100', async () => {
        apiClient.mockResolvedValueOnce({ data: [] });

        const result = await getComments('product', 'prod-doc-1');

        expect(result).toEqual([]);
        expect(apiClient).toHaveBeenCalledTimes(1);
        const [endpoint, options] = apiClient.mock.calls[0];
        expect(endpoint).toContain('/api/comments?');
        expect(endpoint).toContain('pagination%5BpageSize%5D=100');
        expect(options).toEqual({
            next: { revalidate: 3600, tags: ['comments'] },
        });
    });

    test('authOptions.callbacks.session deduplicates concurrent in-flight fetches for the same user', async () => {
        let resolveFetch;
        global.fetch = jest.fn(
            () =>
                new Promise((resolve) => {
                    resolveFetch = () =>
                        resolve({
                            ok: true,
                            headers: { get: () => 'application/json' },
                            json: async () => ({
                                courses: [{ id: 1, slug: 'c1' }],
                                enrolledChapters: [10],
                                role: { id: 1, name: 'Authenticated', type: 'authenticated' },
                            }),
                        });
                })
        );

        const p1 = authOptions.callbacks.session({ session: { user: {} }, token: { id: 42, jwt: 'jwt-a' } });
        const p2 = authOptions.callbacks.session({ session: { user: {} }, token: { id: 42, jwt: 'jwt-a' } });

        expect(global.fetch).toHaveBeenCalledTimes(1);
        resolveFetch();

        const [s1, s2] = await Promise.all([p1, p2]);
        expect(s1.user.enrolledCourses).toEqual([1]);
        expect(s2.user.enrolledCourses).toEqual([1]);

        // After resolution, a subsequent call performs a fresh fetch (no stale session caching)
        global.fetch.mockResolvedValueOnce({
            ok: true,
            headers: { get: () => 'application/json' },
            json: async () => ({
                courses: [{ id: 2, slug: 'c2' }],
                enrolledChapters: [],
                role: { id: 1, name: 'Authenticated', type: 'authenticated' },
            }),
        });
        const s3 = await authOptions.callbacks.session({ session: { user: {} }, token: { id: 42, jwt: 'jwt-a' } });
        expect(global.fetch).toHaveBeenCalledTimes(2);
        expect(s3.user.enrolledCourses).toEqual([2]);
    });

    test('fetchPublishedMapForItems skips empty lists, filters by documentId, and chunks >100 items', async () => {
        const empty = await fetchPublishedMapForItems('/api/products', [], 'jwt');
        expect(empty.size).toBe(0);
        expect(adminFetch).not.toHaveBeenCalled();

        adminFetch.mockResolvedValueOnce({
            data: [{ id: 1, documentId: 'd1', publishedAt: '2026-01-01T00:00:00.000Z' }],
        });
        const map = await fetchPublishedMapForItems(
            '/api/articles',
            [{ documentId: 'd1' }, { documentId: 'd2' }],
            'jwt',
            { requirePublishedAt: true }
        );
        expect(adminFetch).toHaveBeenCalledTimes(1);
        const calledUrl = adminFetch.mock.calls[0][0];
        expect(calledUrl).toContain('/api/articles?');
        expect(calledUrl).toContain('filters%5BdocumentId%5D%5B%24in%5D%5B0%5D=d1');
        expect(calledUrl).toContain('filters%5BdocumentId%5D%5B%24in%5D%5B1%5D=d2');
        expect(calledUrl).toContain('pagination%5Blimit%5D=2');
        expect(map.get('d1')).toBe('2026-01-01T00:00:00.000Z');
        expect(map.has('d2')).toBe(false);

        adminFetch.mockReset();
        adminFetch.mockResolvedValue({ data: [] });
        const many = Array.from({ length: 125 }, (_, i) => ({ documentId: `doc-${i}` }));
        await fetchPublishedMapForItems('/api/products', many, 'jwt');
        expect(adminFetch).toHaveBeenCalledTimes(2);
        expect(adminFetch.mock.calls[0][0]).toContain('pagination%5Blimit%5D=100');
        expect(adminFetch.mock.calls[1][0]).toContain('pagination%5Blimit%5D=25');
    });

    test('getArticleBySlug uses explicit populate instead of populate=*', async () => {
        apiClient.mockResolvedValueOnce({ data: [] });

        await getArticleBySlug('sample-article');

        expect(apiClient).toHaveBeenCalledTimes(1);
        const [endpoint, options] = apiClient.mock.calls[0];
        expect(endpoint).not.toContain('populate=*');
        expect(endpoint).toContain('populate[cover]');
        expect(endpoint).toContain('populate[articles_categories]');
        expect(endpoint).toContain('populate[tags]');
        expect(endpoint).toContain('populate[featured_course]=true');
        expect(endpoint).toContain('populate[featured_product]=true');
        expect(endpoint).not.toContain('comments');
        expect(options).toEqual({
            next: { revalidate: 3600, tags: ['articles'] },
        });
    });
});
