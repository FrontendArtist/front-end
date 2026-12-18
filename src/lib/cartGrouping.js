import { cartItemType } from './cartItemKey';
import { pickShippingOrigin } from './shippingOrigin';

export const DIGITAL_GROUP_KEY = 'digital';
export const DIGITAL_GROUP_LABEL = 'اقلام دیجیتال / دوره‌ها';

/**
 * Groups cart items by shipping origin (`origin:<id>`) for physical products
 * and places digital items (`course`, `chapter`) into a separate `digital` group.
 */
export function groupCartItems(items) {
    const list = Array.isArray(items) ? items : [];
    const physicalMap = new Map();
    const digitalItems = [];

    for (const item of list) {
        if (!item) continue;
        const type = cartItemType(item);
        if (type === 'course' || type === 'chapter') {
            digitalItems.push(item);
            continue;
        }
        const picked = pickShippingOrigin(item.shippingOrigin);
        const originId = picked?.id || 'default';
        const originLabel = picked?.label || 'انبار مرکزی';
        const groupKey = `origin:${originId}`;

        if (!physicalMap.has(groupKey)) {
            physicalMap.set(groupKey, {
                groupKey,
                isDigital: false,
                originId,
                originLabel,
                items: [],
            });
        }
        physicalMap.get(groupKey).items.push(item);
    }

    const physicalGroups = [...physicalMap.values()].sort((a, b) =>
        a.originId.localeCompare(b.originId, 'en'),
    );

    const digitalGroup = digitalItems.length > 0
        ? {
            groupKey: DIGITAL_GROUP_KEY,
            isDigital: true,
            originId: null,
            originLabel: DIGITAL_GROUP_LABEL,
            items: digitalItems,
        }
        : null;

    const groups = digitalGroup ? [...physicalGroups, digitalGroup] : physicalGroups;

    return {
        groups,
        physicalGroups,
        digitalGroup,
        hasPhysical: physicalGroups.length > 0,
        hasDigital: Boolean(digitalGroup),
        isMultiGroup: physicalGroups.length > 1,
    };
}
