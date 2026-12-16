import {
    slugifyCategoryName,
    buildCategoryTree,
    getDescendantIds,
    canMoveCategory,
    flattenCategoryTree,
    filterCategoryTree,
    buildParentSelectOptions,
} from '../categoryTreeUtils';

const SAMPLE = [
    { documentId: 'root-1', name: 'کتاب‌ها', slug: 'books', parentDocumentId: null, parentName: null },
    { documentId: 'sub-1', name: 'تفسیر', slug: 'tafsir', parentDocumentId: 'root-1', parentName: 'کتاب‌ها' },
    { documentId: 'sub-1-1', name: 'تفسیر المیزان', slug: 'almizan', parentDocumentId: 'sub-1', parentName: 'تفسیر' },
    { documentId: 'root-2', name: 'صنایع دستی', slug: 'crafts', parentDocumentId: null, parentName: null },
];

describe('categoryTreeUtils', () => {
    test('slugifyCategoryName normalizes Persian and Latin names', () => {
        expect(slugifyCategoryName('  کتاب‌های   عرفانی _ ویژه! ')).toBe('کتابهای-عرفانی-ویژه');
        expect(slugifyCategoryName('Quran & Tafsir 2026')).toBe('quran-tafsir-2026');
        expect(slugifyCategoryName('')).toBe('');
    });

    test('buildCategoryTree constructs nested tree with depths and handles cycles safely', () => {
        const tree = buildCategoryTree(SAMPLE);
        expect(tree).toHaveLength(2);
        expect(tree[0].documentId).toBe('root-1');
        expect(tree[0].depth).toBe(0);
        expect(tree[0].children).toHaveLength(1);
        expect(tree[0].children[0].documentId).toBe('sub-1');
        expect(tree[0].children[0].depth).toBe(1);
        expect(tree[0].children[0].children[0].documentId).toBe('sub-1-1');
        expect(tree[0].children[0].children[0].depth).toBe(2);

        // Corrupt cycle: a -> b -> a
        const cyclic = [
            { documentId: 'a', name: 'A', slug: 'a', parentDocumentId: 'b' },
            { documentId: 'b', name: 'B', slug: 'b', parentDocumentId: 'a' },
        ];
        const cyclicTree = buildCategoryTree(cyclic);
        expect(cyclicTree.length).toBeGreaterThan(0);
        const flat = flattenCategoryTree(cyclicTree);
        expect(flat.map((c) => c.documentId).sort()).toEqual(['a', 'b']);
    });

    test('getDescendantIds returns all nested descendants', () => {
        const descendants = getDescendantIds(SAMPLE, 'root-1');
        expect(descendants.has('sub-1')).toBe(true);
        expect(descendants.has('sub-1-1')).toBe(true);
        expect(descendants.has('root-2')).toBe(false);
        expect(descendants.has('root-1')).toBe(false);
    });

    test('canMoveCategory validates moves, promotions, and circular guards', () => {
        // Move root-2 under root-1 -> allowed
        expect(canMoveCategory(SAMPLE, 'root-2', 'root-1')).toEqual({ allowed: true });
        // Promote sub-1 to root -> allowed
        expect(canMoveCategory(SAMPLE, 'sub-1', null)).toEqual({ allowed: true });
        // Self drop -> rejected
        expect(canMoveCategory(SAMPLE, 'root-1', 'root-1')).toEqual({ allowed: false, reason: 'self' });
        // Already under same parent -> rejected
        expect(canMoveCategory(SAMPLE, 'sub-1', 'root-1')).toEqual({ allowed: false, reason: 'already-there' });
        expect(canMoveCategory(SAMPLE, 'root-1', null)).toEqual({ allowed: false, reason: 'already-there' });
        // Circular (parent into child or grandchild) -> rejected
        expect(canMoveCategory(SAMPLE, 'root-1', 'sub-1')).toEqual({ allowed: false, reason: 'circular' });
        expect(canMoveCategory(SAMPLE, 'root-1', 'sub-1-1')).toEqual({ allowed: false, reason: 'circular' });
    });

    test('flattenCategoryTree respects collapsedIds and computes counts', () => {
        const tree = buildCategoryTree(SAMPLE);
        const expanded = flattenCategoryTree(tree);
        expect(expanded.map((n) => n.documentId)).toEqual(['root-1', 'sub-1', 'sub-1-1', 'root-2']);
        expect(expanded[0].childCount).toBe(1);
        expect(expanded[0].descendantCount).toBe(2);

        const collapsed = flattenCategoryTree(tree, new Set(['root-1']));
        expect(collapsed.map((n) => n.documentId)).toEqual(['root-1', 'root-2']);
        expect(collapsed[0].isExpanded).toBe(false);
    });

    test('filterCategoryTree preserves parent chain on child match and supports scopes', () => {
        const tree = buildCategoryTree(SAMPLE);

        const searchChild = filterCategoryTree(tree, { query: 'المیزان', scope: 'all' });
        expect(searchChild).toHaveLength(1);
        expect(searchChild[0].documentId).toBe('root-1');
        expect(searchChild[0].children[0].children[0].documentId).toBe('sub-1-1');

        const rootsOnly = filterCategoryTree(tree, { scope: 'roots' });
        expect(rootsOnly.map((n) => n.documentId)).toEqual(['root-1', 'root-2']);
        expect(rootsOnly[0].children).toEqual([]);

        const subsOnly = filterCategoryTree(tree, { scope: 'subs' });
        expect(subsOnly.map((n) => n.documentId)).toEqual(['sub-1', 'sub-1-1']);
    });

    test('buildParentSelectOptions excludes self and descendants', () => {
        const opts = buildParentSelectOptions(SAMPLE, 'root-1');
        expect(opts.map((o) => o.value)).toEqual(['', 'root-2']);

        const optsAll = buildParentSelectOptions(SAMPLE, null);
        expect(optsAll.map((o) => o.value)).toEqual(['', 'root-1', 'sub-1', 'sub-1-1', 'root-2']);
        expect(optsAll[2].label).toBe('— تفسیر');
        expect(optsAll[3].label).toBe('— — تفسیر المیزان');
    });
});
