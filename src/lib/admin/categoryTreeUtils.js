/**
 * @file src/lib/admin/categoryTreeUtils.js
 * @description توابع خالص برای ساخت درخت دسته‌بندی‌ها، اعتبارسنجی جابه‌جایی (جلوگیری از حلقه)، فیلتر و جستجو
 */

/**
 * تولید اسلاگ استاندارد فارسی/لاتین از نام دسته‌بندی
 * @param {string} name
 * @returns {string}
 */
export function slugifyCategoryName(name) {
    if (typeof name !== 'string') return '';
    return name
        .trim()
        .toLowerCase()
        .replace(/[\s_]+/g, '-')
        .replace(/[^a-z0-9\u0600-\u06FF-]/g, '')
        .replace(/-+/g, '-')
        .replace(/^-+|-+$/g, '');
}

/**
 * ساخت ساختار درختی از آرایه مسطح دسته‌بندی‌ها (با محافظت در برابر چرخه‌های خراب)
 * @param {Array} flatCategories
 * @returns {Array}
 */
export function buildCategoryTree(flatCategories = []) {
    if (!Array.isArray(flatCategories) || flatCategories.length === 0) return [];

    const byId = new Map();
    for (const cat of flatCategories) {
        if (!cat?.documentId) continue;
        byId.set(cat.documentId, {
            ...cat,
            depth: 0,
            children: [],
        });
    }

    const roots = [];
    for (const node of byId.values()) {
        const parentId = node.parentDocumentId;
        if (parentId && parentId !== node.documentId && byId.has(parentId)) {
            byId.get(parentId).children.push(node);
        } else {
            roots.push(node);
        }
    }

    // شناسایی گره‌هایی که درون چرخهٔ خراب قرار دارند و به هیچ ریشه‌ای وصل نیستند
    const visited = new Set();
    function assignDepth(node, depth, ancestors) {
        if (ancestors.has(node.documentId)) return;
        visited.add(node.documentId);
        node.depth = depth;
        const nextAncestors = new Set(ancestors);
        nextAncestors.add(node.documentId);
        node.children = node.children.filter((child) => !nextAncestors.has(child.documentId));
        for (const child of node.children) {
            assignDepth(child, depth + 1, nextAncestors);
        }
    }

    for (const root of roots) {
        assignDepth(root, 0, new Set());
    }

    // اگر چرخه‌ای در داده‌ها وجود داشت، اولین گرهٔ بازدیدنشده را به ریشه ارتقا بده تا هیچ داده‌ای گم نشود
    for (const node of byId.values()) {
        if (!visited.has(node.documentId)) {
            node.parentDocumentId = null;
            node.parentName = null;
            roots.push(node);
            assignDepth(node, 0, new Set());
        }
    }

    return roots;
}

/**
 * استخراج مجموعه شناسه‌های تمام فرزندان و نوادگان یک دسته‌بندی (برای جلوگیری از حلقه)
 * @param {Array} flatCategories
 * @param {string} rootDocumentId
 * @returns {Set<string>}
 */
export function getDescendantIds(flatCategories = [], rootDocumentId) {
    const descendants = new Set();
    if (!rootDocumentId || !Array.isArray(flatCategories)) return descendants;

    const childrenByParent = new Map();
    for (const cat of flatCategories) {
        if (!cat?.documentId || !cat.parentDocumentId) continue;
        if (!childrenByParent.has(cat.parentDocumentId)) {
            childrenByParent.set(cat.parentDocumentId, []);
        }
        childrenByParent.get(cat.parentDocumentId).push(cat.documentId);
    }

    const queue = [rootDocumentId];
    const seen = new Set([rootDocumentId]);
    while (queue.length > 0) {
        const current = queue.shift();
        const children = childrenByParent.get(current) || [];
        for (const childId of children) {
            if (!seen.has(childId)) {
                seen.add(childId);
                descendants.add(childId);
                queue.push(childId);
            }
        }
    }

    return descendants;
}

/**
 * بررسی مجاز بودن انتقال یک دسته‌بندی به زیرمجموعهٔ والد جدید (یا سطح اول با null)
 * @param {Array} flatCategories
 * @param {string} draggedId
 * @param {string|null} targetParentId
 * @returns {{ allowed: boolean, reason?: 'not-found'|'self'|'already-there'|'circular' }}
 */
export function canMoveCategory(flatCategories = [], draggedId, targetParentId = null) {
    if (!draggedId || !Array.isArray(flatCategories)) {
        return { allowed: false, reason: 'not-found' };
    }

    const dragged = flatCategories.find((c) => c.documentId === draggedId);
    if (!dragged) {
        return { allowed: false, reason: 'not-found' };
    }

    const normalizedTarget = targetParentId || null;
    if (normalizedTarget && normalizedTarget === draggedId) {
        return { allowed: false, reason: 'self' };
    }

    const currentParent = dragged.parentDocumentId || null;
    if (currentParent === normalizedTarget) {
        return { allowed: false, reason: 'already-there' };
    }

    if (normalizedTarget) {
        const descendants = getDescendantIds(flatCategories, draggedId);
        if (descendants.has(normalizedTarget)) {
            return { allowed: false, reason: 'circular' };
        }
    }

    return { allowed: true };
}

function countDescendants(node) {
    if (!node?.children?.length) return 0;
    let total = node.children.length;
    for (const child of node.children) {
        total += countDescendants(child);
    }
    return total;
}

/**
 * تبدیل درخت به آرایه مسطح برای رندر در جدول (با رعایت وضعیت باز/بسته بودن گره‌ها)
 * @param {Array} tree
 * @param {Set<string>} collapsedIds
 * @returns {Array}
 */
export function flattenCategoryTree(tree = [], collapsedIds = new Set()) {
    const result = [];

    function walk(nodes, depth) {
        for (const node of nodes) {
            const childCount = node.children?.length || 0;
            const descendantCount = countDescendants(node);
            const isExpanded = !collapsedIds.has(node.documentId);
            result.push({
                ...node,
                depth,
                childCount,
                descendantCount,
                isExpanded,
            });
            if (childCount > 0 && isExpanded) {
                walk(node.children, depth + 1);
            }
        }
    }

    walk(tree, 0);
    return result;
}

function matchesQuery(cat, lowerQuery) {
    if (!lowerQuery) return true;
    return (
        (cat.name || '').toLowerCase().includes(lowerQuery) ||
        (cat.slug || '').toLowerCase().includes(lowerQuery)
    );
}

/**
 * فیلتر کردن درخت دسته‌بندی‌ها بر اساس متن جستجو و نوع نمایش (همه / اصلی / زیر‌دسته)
 * @param {Array} tree
 * @param {{ query?: string, scope?: 'all'|'roots'|'subs' }} [options]
 * @returns {Array}
 */
export function filterCategoryTree(tree = [], { query = '', scope = 'all' } = {}) {
    if (!Array.isArray(tree)) return [];
    const lowerQuery = query.trim().toLowerCase();

    if (scope === 'roots') {
        return tree
            .filter((node) => matchesQuery(node, lowerQuery))
            .map((node) => ({ ...node, depth: 0, children: [] }));
    }

    if (scope === 'subs') {
        const subs = [];
        function collectSubs(nodes, parentName) {
            for (const node of nodes) {
                if (node.depth > 0 && matchesQuery(node, lowerQuery)) {
                    subs.push({
                        ...node,
                        parentName: node.parentName || parentName || null,
                        children: [],
                    });
                }
                if (node.children?.length) {
                    collectSubs(node.children, node.name);
                }
            }
        }
        collectSubs(tree, null);
        return subs;
    }

    // scope === 'all'
    if (!lowerQuery) return tree;

    function filterNodes(nodes) {
        const out = [];
        for (const node of nodes) {
            const selfMatches = matchesQuery(node, lowerQuery);
            if (selfMatches) {
                out.push({
                    ...node,
                    children: node.children || [],
                });
                continue;
            }
            const filteredChildren = filterNodes(node.children || []);
            if (filteredChildren.length > 0) {
                out.push({
                    ...node,
                    children: filteredChildren,
                });
            }
        }
        return out;
    }

    return filterNodes(tree);
}

/**
 * ساخت گزینه‌های انتخاب والد برای AdminSelect (با حذف خود دسته‌بندی و تمام زیرمجموعه‌هایش)
 * @param {Array} flatCategories
 * @param {string|null} excludeDocumentId
 * @returns {Array<{ value: string, label: string }>}
 */
export function buildParentSelectOptions(flatCategories = [], excludeDocumentId = null) {
    const options = [{ value: '', label: 'بدون والد (دستهٔ اصلی - سطح اول)' }];
    if (!Array.isArray(flatCategories) || flatCategories.length === 0) return options;

    const excluded = new Set();
    if (excludeDocumentId) {
        excluded.add(excludeDocumentId);
        for (const descId of getDescendantIds(flatCategories, excludeDocumentId)) {
            excluded.add(descId);
        }
    }

    const tree = buildCategoryTree(flatCategories);
    const flatOrdered = flattenCategoryTree(tree);

    for (const cat of flatOrdered) {
        if (excluded.has(cat.documentId)) continue;
        const prefix = cat.depth > 0 ? `${'— '.repeat(cat.depth)}` : '';
        options.push({
            value: cat.documentId,
            label: `${prefix}${cat.name}`,
        });
    }

    return options;
}
