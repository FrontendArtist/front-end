import { dedupeCourses, isCourseDraft, isCoursePublished, getCourseDedupeKey } from '../courseDeduplication';
import { isCoursePurchasedByUser } from '../courseAccessUtils';
import { checkCourseAccess } from '../ordersApi';

describe('courseDeduplication helper', () => {
    const draftV1 = { id: 10, documentId: 'crs_doc_1', title: 'دوره الف', slug: 'course-a', publishedAt: null };
    const pubV1 = { id: 11, documentId: 'crs_doc_1', title: 'دوره الف (منتشرشده)', slug: 'course-a', publishedAt: '2026-10-01T10:00:00.000Z' };

    test('null, undefined, and empty array return []', () => {
        expect(dedupeCourses(null)).toEqual([]);
        expect(dedupeCourses(undefined)).toEqual([]);
        expect(dedupeCourses([])).toEqual([]);
        expect(dedupeCourses('invalid')).toEqual([]);
    });

    test('Draft before Published picks Published', () => {
        const res = dedupeCourses([draftV1, pubV1]);
        expect(res).toHaveLength(1);
        expect(res[0]).toEqual(pubV1);
    });

    test('Published before Draft picks Published', () => {
        const res = dedupeCourses([pubV1, draftV1]);
        expect(res).toHaveLength(1);
        expect(res[0]).toEqual(pubV1);
    });

    test('Published only returns that course', () => {
        expect(dedupeCourses([pubV1], { excludeDrafts: false })).toEqual([pubV1]);
        expect(dedupeCourses([pubV1], { excludeDrafts: true })).toEqual([pubV1]);
    });

    test('Draft only is kept for admin and excluded for public outputs', () => {
        expect(dedupeCourses([draftV1], { excludeDrafts: false })).toEqual([draftV1]);
        expect(dedupeCourses([draftV1], { excludeDrafts: true })).toEqual([]);
    });

    test('missing publishedAt is NOT treated as Draft', () => {
        const noPublishedAt = { id: 20, documentId: 'crs_doc_2', title: 'دوره ب', slug: 'course-b' };
        expect(isCourseDraft(noPublishedAt)).toBe(false);
        expect(isCoursePublished(noPublishedAt)).toBe(false);
        expect(dedupeCourses([noPublishedAt], { excludeDrafts: true })).toEqual([noPublishedAt]);
        expect(dedupeCourses([draftV1, { ...noPublishedAt, documentId: 'crs_doc_1' }])).toEqual([
            { ...noPublishedAt, documentId: 'crs_doc_1' },
        ]);
        expect(dedupeCourses([{ ...noPublishedAt, documentId: 'crs_doc_1' }, pubV1])).toEqual([pubV1]);
    });

    test('missing documentId falls back to numeric id', () => {
        const c1 = { id: 30, title: 'دوره ج', slug: 'course-c', publishedAt: '2026-10-01T00:00:00.000Z' };
        const c1Dup = { id: 30, title: 'دوره ج', slug: 'course-c', publishedAt: null };
        expect(getCourseDedupeKey(c1)).toBe('id:30');
        expect(dedupeCourses([c1Dup, c1])).toEqual([c1]);
    });

    test('two distinct courses with identical title and slug are NOT merged', () => {
        const courseA = { id: 41, documentId: 'doc_a', title: 'عنوان مشابه', slug: 'same-slug', publishedAt: '2026-10-01T00:00:00.000Z' };
        const courseB = { id: 42, documentId: 'doc_b', title: 'عنوان مشابه', slug: 'same-slug', publishedAt: '2026-10-02T00:00:00.000Z' };
        const res = dedupeCourses([courseA, courseB]);
        expect(res).toHaveLength(2);
        expect(res).toEqual([courseA, courseB]);
    });

    test('ownership survives Published numeric id change via enrolledCourseDocumentIds', async () => {
        const republishedCourse = { id: 999, documentId: 'crs_doc_stable', slug: 'new-slug' };
        const session = {
            user: {
                id: 7,
                enrolledCourses: [101], // old numeric Published id before re-publish
                enrolledCourseDocumentIds: ['crs_doc_stable'],
                enrolledSlugs: ['old-slug'],
            },
        };

        expect(isCoursePurchasedByUser(republishedCourse, { session })).toBe(true);

        global.fetch = jest.fn().mockResolvedValue({
            ok: true,
            status: 200,
            text: async () => JSON.stringify({ data: [] }),
        });

        const access = await checkCourseAccess(7, 999, 'new-slug', session.user, 'crs_doc_stable');
        expect(access.hasAccess).toBe(true);
    });

    test('Draft-only course in user.courses does NOT grant access in checkCourseAccess', async () => {
        const originalFetch = global.fetch;
        global.fetch = jest.fn()
            .mockResolvedValueOnce({
                ok: true,
                status: 200,
                text: async () => JSON.stringify({ data: [] }),
            })
            .mockResolvedValueOnce({
                ok: true,
                status: 200,
                text: async () => JSON.stringify({
                    id: 7,
                    courses: [{ id: 50, documentId: 'draft_only_doc', slug: 'secret-draft', publishedAt: null }],
                }),
            });

        try {
            const access = await checkCourseAccess(7, 50, 'secret-draft', { id: 7 }, 'draft_only_doc');
            expect(access.hasAccess).toBe(false);
        } finally {
            global.fetch = originalFetch;
        }
    });
});
