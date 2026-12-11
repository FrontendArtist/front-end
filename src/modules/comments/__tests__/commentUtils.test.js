import {
    toPersianDigits,
    calculateRatingStats,
    countCommentsAndReplies,
    sortComments,
    isOfficialAdminComment,
} from '../commentUtils';

describe('commentUtils', () => {
    describe('toPersianDigits', () => {
        test('converts ASCII digits to Persian digits and handles nullish values', () => {
            expect(toPersianDigits(4.6)).toBe('۴.۶');
            expect(toPersianDigits('10 / 1000')).toBe('۱۰ / ۱۰۰۰');
            expect(toPersianDigits(0)).toBe('۰');
            expect(toPersianDigits(null)).toBe('');
            expect(toPersianDigits(undefined)).toBe('');
        });
    });

    describe('calculateRatingStats', () => {
        test('calculates average and count strictly from top-level comments, ignoring nested replies', () => {
            const comments = [
                {
                    id: 1,
                    rating: 5,
                    replies: [
                        { id: 11, rating: 5, replies: [{ id: 111, rating: 5, replies: [] }] },
                        { id: 12, rating: 5, replies: [] },
                    ],
                },
                {
                    id: 2,
                    rating: 4,
                    replies: [
                        { id: 21, rating: 5, replies: [] },
                        { id: 22, rating: 5, replies: [] },
                    ],
                },
                {
                    id: 3,
                    rating: 3,
                    replies: [{ id: 31, rating: 5, replies: [] }],
                },
                {
                    id: 4,
                    rating: 5,
                    replies: [],
                },
            ];

            expect(calculateRatingStats(comments)).toEqual({ avg: '4.3', count: 4 });
        });

        test('returns zero stats for empty or unrated comments', () => {
            expect(calculateRatingStats([])).toEqual({ avg: '0', count: 0 });
            expect(calculateRatingStats([{ id: 1, rating: 0 }])).toEqual({ avg: '0', count: 0 });
        });
    });

    describe('countCommentsAndReplies', () => {
        test('counts root comments and nested replies separately', () => {
            const comments = [
                {
                    id: 1,
                    replies: [
                        { id: 11, replies: [{ id: 111, replies: [] }] },
                        { id: 12, replies: [] },
                    ],
                },
                { id: 2, replies: [] },
            ];

            expect(countCommentsAndReplies(comments)).toEqual({
                rootCount: 2,
                repliesCount: 3,
                totalCount: 5,
            });
        });

        test('returns zeros for empty input', () => {
            expect(countCommentsAndReplies([])).toEqual({
                rootCount: 0,
                repliesCount: 0,
                totalCount: 0,
            });
        });
    });

    describe('sortComments', () => {
        const base = [
            { id: 'a', rating: 3, createdAt: '2026-01-01T10:00:00Z' },
            { id: 'b', rating: 5, createdAt: '2026-01-02T10:00:00Z' },
            { id: 'c', rating: 5, createdAt: '2026-01-03T10:00:00Z' },
        ];

        test('sorts by newest without mutating original array', () => {
            const sorted = sortComments(base, 'newest');
            expect(sorted.map((i) => i.id)).toEqual(['c', 'b', 'a']);
            expect(base.map((i) => i.id)).toEqual(['a', 'b', 'c']);
        });

        test('sorts by highest rating with newest tie-breaker', () => {
            const sorted = sortComments(base, 'highest');
            expect(sorted.map((i) => i.id)).toEqual(['c', 'b', 'a']);
        });

        test('sorts by lowest rating with newest tie-breaker', () => {
            const sorted = sortComments(base, 'lowest');
            expect(sorted.map((i) => i.id)).toEqual(['a', 'c', 'b']);
        });
    });

    describe('isOfficialAdminComment', () => {
        test('blocks logged-in regular users from spoofing admin badge via display name', () => {
            expect(
                isOfficialAdminComment({ name: 'مدیریت', user: { id: 42, username: 'u' } })
            ).toBe(false);
            expect(
                isOfficialAdminComment({ name: 'پشتیبانی طرح الهی', user: { id: 42, username: 'u' } })
            ).toBe(false);
        });

        test('allows Strapi backoffice admin replies (user.id === 0) and role === "admin"', () => {
            expect(
                isOfficialAdminComment({ name: 'مدیریت', user: { id: 0, username: 'کاربر مهمان' } })
            ).toBe(true);
            expect(
                isOfficialAdminComment({ name: 'مدیر', user: null })
            ).toBe(true);
            expect(
                isOfficialAdminComment({ name: 'پشتیبان', user: { id: 1, role: 'admin' } })
            ).toBe(true);
        });
    });
});
