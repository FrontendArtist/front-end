import { groupCartItems } from '../cartGrouping';

describe('cartGrouping', () => {
    it('separates physical products by shippingOrigin.id and places courses/chapters into digital group', () => {
        const items = [
            { id: '1', type: 'product', title: 'کالای تبریز', shippingOrigin: { id: 'tabriz', label: 'تبریز' } },
            { id: '2', type: 'product', title: 'کالای رامسر', shippingOrigin: { id: 'ramsar', label: 'رامسر' } },
            { id: '3', type: 'course', title: 'دوره ۱' },
            { id: '4', type: 'chapter', title: 'فصل ۱' },
        ];

        const result = groupCartItems(items);
        expect(result.isMultiGroup).toBe(true);
        expect(result.hasPhysical).toBe(true);
        expect(result.hasDigital).toBe(true);
        expect(result.groups.map((g) => g.groupKey)).toEqual(['origin:ramsar', 'origin:tabriz', 'digital']);
        expect(result.digitalGroup.items).toHaveLength(2);
    });

    it('marks single-origin physical cart as not multi-group', () => {
        const items = [
            { id: '1', type: 'product', shippingOrigin: { id: 'tabriz', label: 'تبریز' } },
            { id: '2', type: 'product', shippingOrigin: { id: 'tabriz', label: 'تبریز' } },
        ];

        const result = groupCartItems(items);
        expect(result.isMultiGroup).toBe(false);
        expect(result.groups).toHaveLength(1);
        expect(result.groups[0].items).toHaveLength(2);
    });
});
