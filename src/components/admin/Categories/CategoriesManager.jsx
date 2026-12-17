'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
    ChevronDown,
    ChevronLeft,
    CornerDownLeft,
    FolderPlus,
    FolderTree,
    Image as ImageIcon,
    Pencil,
    Plus,
    Trash2,
} from 'lucide-react';
import AdminPageHeader from '../Shared/AdminPageHeader';
import AdminButton from '../Shared/AdminButton';
import AdminBadge from '../Shared/AdminBadge';
import AdminSearch from '../Shared/AdminSearch';
import AdminTabs, { AdminFilterChips } from '../Shared/AdminTabs';
import { AdminTable, AdminTableContainer, AdminToolbar } from '../Shared/AdminTable';
import AdminConfirmDialog from '../Shared/AdminConfirmDialog';
import { AdminEmptyState } from '../Shared/AdminStates';
import { AdminToastViewport, useAdminToast } from '../Shared/AdminToast';
import CategoryFormModal from './CategoryFormModal';
import CategoryOrganizeBoard from './CategoryOrganizeBoard';
import { STRAPI_API_URL } from '@/lib/api';
import { deleteAdminCategory, toggleCategoryPublish, updateAdminCategory } from '@/lib/client/admin/categoriesClient';
import {
    buildCategoryTree,
    canMoveCategory,
    filterCategoryTree,
    flattenCategoryTree,
    getDescendantIds,
} from '@/lib/admin/categoryTreeUtils';
import styles from './Categories.module.scss';

function resolveImageUrl(url) {
    if (!url) return null;
    return url.startsWith('http') ? url : `${STRAPI_API_URL}${url}`;
}

export default function CategoriesManager({ initialCategories = [] }) {
    const router = useRouter();
    const { toasts, toast, dismiss } = useAdminToast();

    const [categories, setCategories] = useState(initialCategories);
    const [pendingMoves, setPendingMoves] = useState({}); // { [documentId]: parentDocumentId | null }
    const [savingChanges, setSavingChanges] = useState(false);
    const [pendingTabSwitch, setPendingTabSwitch] = useState(null);
    const [activeTab, setActiveTab] = useState('list');
    const [scope, setScope] = useState('all');
    const [searchQuery, setSearchQuery] = useState('');
    const [collapsedIds, setCollapsedIds] = useState(() => new Set());
    const [loadingToggle, setLoadingToggle] = useState({});

    // Modal state (create / edit / add subcategory)
    const [modalOpen, setModalOpen] = useState(false);
    const [editingCategory, setEditingCategory] = useState(null);
    const [defaultParentId, setDefaultParentId] = useState(null);

    // Delete confirm dialog state
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [deleteLoading, setDeleteLoading] = useState(false);

    const pendingIds = useMemo(() => new Set(Object.keys(pendingMoves)), [pendingMoves]);
    const pendingCount = pendingIds.size;

    // اعمال تغییراتِ ذخیره نشده روی لیست دسته‌ها برای پیش‌نمایش زنده در تب مرتب‌سازی
    const effectiveCategories = useMemo(() => {
        if (pendingCount === 0) return categories;
        const nameById = new Map(categories.map((c) => [c.documentId, c.name]));
        return categories.map((c) => {
            if (!Object.prototype.hasOwnProperty.call(pendingMoves, c.documentId)) {
                return c;
            }
            const nextParentId = pendingMoves[c.documentId] || null;
            return {
                ...c,
                parentDocumentId: nextParentId,
                parentName: nextParentId ? (nameById.get(nextParentId) || null) : null,
            };
        });
    }, [categories, pendingMoves, pendingCount]);

    const tree = useMemo(() => buildCategoryTree(categories), [categories]);
    const organizeTree = useMemo(() => buildCategoryTree(effectiveCategories), [effectiveCategories]);

    const rootCount = useMemo(
        () => categories.filter((c) => !c.parentDocumentId).length,
        [categories]
    );
    const organizeRootCount = useMemo(
        () => effectiveCategories.filter((c) => !c.parentDocumentId).length,
        [effectiveCategories]
    );
    const subCount = categories.length - rootCount;

    const filteredTree = useMemo(
        () => filterCategoryTree(
            activeTab === 'organize' ? organizeTree : tree,
            { query: searchQuery, scope: activeTab === 'list' ? scope : 'all' }
        ),
        [tree, organizeTree, searchQuery, scope, activeTab]
    );

    const effectiveCollapsed = useMemo(
        () => (searchQuery.trim() ? new Set() : collapsedIds),
        [searchQuery, collapsedIds]
    );

    const flatRows = useMemo(() => {
        if (activeTab === 'list' && scope === 'subs') {
            return filteredTree.map((item) => ({
                ...item,
                depth: 0,
                childCount: 0,
                descendantCount: 0,
                isExpanded: true,
            }));
        }
        return flattenCategoryTree(filteredTree, effectiveCollapsed);
    }, [filteredTree, effectiveCollapsed, activeTab, scope]);

    const toggleCollapse = (docId) => {
        setCollapsedIds((prev) => {
            const next = new Set(prev);
            if (next.has(docId)) next.delete(docId);
            else next.add(docId);
            return next;
        });
    };

    const expandAll = () => setCollapsedIds(new Set());
    const collapseAll = () => {
        const source = activeTab === 'organize' ? effectiveCategories : categories;
        const allParents = new Set(
            source.filter((c) => source.some((child) => child.parentDocumentId === c.documentId))
                .map((c) => c.documentId)
        );
        setCollapsedIds(allParents);
    };

    const openCreateRoot = () => {
        setEditingCategory(null);
        setDefaultParentId(null);
        setModalOpen(true);
    };

    const openCreateSubcategory = (parentCat) => {
        setEditingCategory(null);
        setDefaultParentId(parentCat.documentId);
        setModalOpen(true);
    };

    const openEditModal = (cat) => {
        setEditingCategory(cat);
        setDefaultParentId(null);
        setModalOpen(true);
    };

    const handleSavedCategory = (savedCat, isEdit) => {
        setCategories((prev) => {
            if (!isEdit) {
                return [...prev, savedCat];
            }
            return prev.map((c) => {
                if (c.documentId === savedCat.documentId) return savedCat;
                if (c.parentDocumentId === savedCat.documentId) {
                    return { ...c, parentName: savedCat.name };
                }
                return c;
            });
        });
        if (isEdit) {
            setPendingMoves((prev) => {
                if (!Object.prototype.hasOwnProperty.call(prev, savedCat.documentId)) return prev;
                const next = { ...prev };
                delete next[savedCat.documentId];
                return next;
            });
        }
        if (savedCat.parentDocumentId) {
            setCollapsedIds((prev) => {
                if (!prev.has(savedCat.parentDocumentId)) return prev;
                const next = new Set(prev);
                next.delete(savedCat.parentDocumentId);
                return next;
            });
        }
        router.refresh();
    };

    const handleStageMove = (draggedId, targetParentId) => {
        const check = canMoveCategory(effectiveCategories, draggedId, targetParentId);
        if (!check.allowed) {
            if (check.reason === 'circular') {
                toast('نمی‌توان یک دسته‌بندی را داخل زیر‌دستهٔ خودش قرار داد', 'error');
            }
            return;
        }

        const saved = categories.find((c) => c.documentId === draggedId);
        if (!saved) return;

        const normalizedTarget = targetParentId || null;
        const savedParent = saved.parentDocumentId || null;

        setPendingMoves((prev) => {
            const next = { ...prev };
            if (normalizedTarget === savedParent) {
                delete next[draggedId];
            } else {
                next[draggedId] = normalizedTarget;
            }
            return next;
        });

        if (normalizedTarget) {
            setCollapsedIds((prev) => {
                if (!prev.has(normalizedTarget)) return prev;
                const next = new Set(prev);
                next.delete(normalizedTarget);
                return next;
            });
        }
    };

    const handleCancelChanges = () => {
        setPendingMoves({});
        toast('تغییرات ساختار لغو شد', 'info');
    };

    const handleSaveChanges = async () => {
        const entries = Object.entries(pendingMoves);
        if (entries.length === 0) return;

        setSavingChanges(true);
        const committedIds = [];
        const updatedMap = new Map();
        let lastError = null;

        for (const [docId, targetParentId] of entries) {
            const cat = categories.find((c) => c.documentId === docId);
            if (!cat) continue;
            try {
                const res = await updateAdminCategory(docId, {
                    parent: targetParentId || null,
                    isPublished: Boolean(cat.publishedAt),
                });
                committedIds.push(docId);
                if (res?.category) {
                    updatedMap.set(docId, res.category);
                } else {
                    const targetParent = targetParentId
                        ? categories.find((c) => c.documentId === targetParentId)
                        : null;
                    updatedMap.set(docId, {
                        ...cat,
                        parentDocumentId: targetParentId || null,
                        parentName: targetParent?.name || null,
                    });
                }
            } catch (err) {
                lastError = err;
            }
        }

        if (committedIds.length > 0) {
            setCategories((prev) =>
                prev.map((c) => (updatedMap.has(c.documentId) ? updatedMap.get(c.documentId) : c))
            );
            setPendingMoves((prev) => {
                const next = { ...prev };
                for (const id of committedIds) {
                    delete next[id];
                }
                return next;
            });
            router.refresh();
        }

        setSavingChanges(false);

        if (lastError) {
            toast(lastError.message || 'خطا در ذخیره برخی تغییرات ساختار', 'error');
        } else {
            toast(
                `${new Intl.NumberFormat('fa-IR').format(committedIds.length)} تغییر ساختار با موفقیت ذخیره شد`,
                'success'
            );
        }
    };

    const handleTabChange = (nextTab) => {
        if (nextTab === activeTab) return;
        if (activeTab === 'organize' && pendingCount > 0) {
            setPendingTabSwitch(nextTab);
            return;
        }
        setActiveTab(nextTab);
    };

    const confirmTabSwitchDiscard = () => {
        if (!pendingTabSwitch) return;
        setPendingMoves({});
        setActiveTab(pendingTabSwitch);
        setPendingTabSwitch(null);
    };

    const handleTogglePublish = async (cat) => {
        const docId = cat.documentId;
        if (loadingToggle[docId]) return;

        const nextPublished = !cat.publishedAt;
        const prevPublishedAt = cat.publishedAt;
        const optimisticPublishedAt = nextPublished ? new Date().toISOString() : null;

        setCategories((prev) =>
            prev.map((c) =>
                c.documentId === docId ? { ...c, publishedAt: optimisticPublishedAt } : c
            )
        );
        setLoadingToggle((prev) => ({ ...prev, [docId]: true }));

        try {
            const res = await toggleCategoryPublish(docId, nextPublished);
            if (res?.category) {
                setCategories((prev) =>
                    prev.map((c) => (c.documentId === docId ? res.category : c))
                );
            }
            toast(
                nextPublished
                    ? `دسته‌بندی «${cat.name}» منتشر شد`
                    : `دسته‌بندی «${cat.name}» به پیش‌نویس منتقل شد`,
                'success'
            );
            router.refresh();
        } catch (err) {
            setCategories((prev) =>
                prev.map((c) =>
                    c.documentId === docId ? { ...c, publishedAt: prevPublishedAt } : c
                )
            );
            toast(err.message || 'خطا در بروزرسانی وضعیت انتشار دسته‌بندی', 'error');
        } finally {
            setLoadingToggle((prev) => ({ ...prev, [docId]: false }));
        }
    };

    const handleConfirmDelete = async () => {
        if (!deleteTarget) return;
        setDeleteLoading(true);
        const targetId = deleteTarget.documentId;
        const targetName = deleteTarget.name;

        try {
            await deleteAdminCategory(targetId);
            setCategories((prev) =>
                prev
                    .filter((c) => c.documentId !== targetId)
                    .map((c) =>
                        c.parentDocumentId === targetId
                            ? { ...c, parentDocumentId: null, parentName: null }
                            : c
                    )
            );
            setPendingMoves((prev) => {
                const next = { ...prev };
                delete next[targetId];
                for (const [docId, parentId] of Object.entries(next)) {
                    if (parentId === targetId) {
                        delete next[docId];
                    }
                }
                return next;
            });
            toast(`دسته‌بندی «${targetName}» حذف شد`, 'success');
            setDeleteTarget(null);
            router.refresh();
        } catch (err) {
            toast(err.message || 'خطا در حذف دسته‌بندی', 'error');
        } finally {
            setDeleteLoading(false);
        }
    };

    const deleteWarningMessage = useMemo(() => {
        if (!deleteTarget) return '';
        const descendantsCount = getDescendantIds(categories, deleteTarget.documentId).size;
        const productsCount = deleteTarget.productsCount || 0;
        const details = [];
        if (descendantsCount > 0) {
            details.push(`${new Intl.NumberFormat('fa-IR').format(descendantsCount)} زیر‌دسته`);
        }
        if (productsCount > 0) {
            details.push(`${new Intl.NumberFormat('fa-IR').format(productsCount)} محصول متصل`);
        }
        const suffix = details.length > 0
            ? ` این دسته‌بندی دارای ${details.join(' و ')} است و زیر‌دسته‌های مستقیم آن به سطح اول منتقل خواهند شد.`
            : '';
        return `آیا از حذف دسته‌بندی «${deleteTarget.name}» اطمینان دارید؟${suffix} این عمل غیرقابل بازگشت است.`;
    }, [deleteTarget, categories]);

    const countLabel = `${new Intl.NumberFormat('fa-IR').format(categories.length)} دسته‌بندی`;

    const tabs = [
        {
            id: 'list',
            label: 'لیست دسته‌بندی‌ها',
            count: new Intl.NumberFormat('fa-IR').format(categories.length),
        },
        {
            id: 'organize',
            label: 'مرتب‌سازی و ساختار',
            count: new Intl.NumberFormat('fa-IR').format(
                activeTab === 'organize' ? organizeRootCount : rootCount
            ),
            hot: pendingCount > 0,
        },
    ];

    const scopeChips = [
        {
            id: 'all',
            label: `همه (${new Intl.NumberFormat('fa-IR').format(categories.length)})`,
            active: scope === 'all',
            onClick: () => setScope('all'),
        },
        {
            id: 'roots',
            label: `دسته‌های اصلی (${new Intl.NumberFormat('fa-IR').format(rootCount)})`,
            active: scope === 'roots',
            onClick: () => setScope('roots'),
        },
        {
            id: 'subs',
            label: `زیر‌دسته‌ها (${new Intl.NumberFormat('fa-IR').format(subCount)})`,
            active: scope === 'subs',
            onClick: () => setScope('subs'),
        },
    ];

    const tableHeaders = ['تصویر', 'نام دسته‌بندی', 'اسلاگ', 'نوع / والد', 'محصولات', 'وضعیت', 'انتشار', 'عملیات'];

    return (
        <>
            <AdminPageHeader
                icon={FolderTree}
                title="مدیریت دسته‌بندی‌ها"
                subtitle="ساخت، ویرایش و سازمان‌دهی دسته‌ها و زیر‌دسته‌های محصولات"
                count={countLabel}
                actions={
                    <AdminButton variant="primary" icon={Plus} onClick={openCreateRoot}>
                        دسته‌بندی جدید
                    </AdminButton>
                }
            />

            <AdminTableContainer className={styles.pageSection}>
                <AdminToolbar className={styles.toolbar}>
                    <AdminTabs
                        tabs={tabs}
                        activeTab={activeTab}
                        onChange={handleTabChange}
                        ariaLabel="نمای مدیریت دسته‌بندی‌ها"
                    />
                    <AdminSearch
                        placeholder="جستجو (نام، اسلاگ)..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                    />
                </AdminToolbar>

                {activeTab === 'list' ? (
                    <>
                        <div className={styles.scopeBar}>
                            <AdminFilterChips chips={scopeChips} />
                            {scope === 'all' && categories.length > 0 && (
                                <div className={styles.treeControls}>
                                    <AdminButton variant="ghost" size="sm" onClick={expandAll}>
                                        باز کردن همه
                                    </AdminButton>
                                    <AdminButton variant="ghost" size="sm" onClick={collapseAll}>
                                        بستن همه
                                    </AdminButton>
                                </div>
                            )}
                        </div>

                        {flatRows.length === 0 ? (
                            <AdminEmptyState
                                icon={FolderTree}
                                title={searchQuery ? 'دسته‌بندی با این مشخصات یافت نشد' : 'هنوز دسته‌بندی ثبت نشده است'}
                                description={
                                    searchQuery
                                        ? 'عبارت جستجو را تغییر دهید یا فیلترها را بازنشانی کنید.'
                                        : 'برای شروع، اولین دسته‌بندی محصولات را ایجاد کنید.'
                                }
                                action={!searchQuery && (
                                    <AdminButton variant="primary" icon={Plus} onClick={openCreateRoot}>
                                        ایجاد دسته‌بندی جدید
                                    </AdminButton>
                                )}
                            />
                        ) : (
                            <AdminTable headers={tableHeaders} className={styles.categoriesTable}>
                                {flatRows.map((cat) => {
                                    const imgUrl = resolveImageUrl(cat.image?.url);
                                    const isPublished = Boolean(cat.publishedAt);
                                    const hasChildren = cat.childCount > 0;

                                    return (
                                        <tr key={cat.documentId}>
                                            <td data-label="تصویر">
                                                {imgUrl ? (
                                                    <img
                                                        src={imgUrl}
                                                        alt={cat.name}
                                                        className={styles.thumbnail}
                                                    />
                                                ) : (
                                                    <div className={styles.thumbnailPlaceholder}>
                                                        <ImageIcon size={18} aria-hidden="true" />
                                                    </div>
                                                )}
                                            </td>

                                            <td className={styles.mobileFullCell}>
                                                <div
                                                    className={`${styles.nameCell} ${cat.depth > 0 ? (styles[`nameCell--d${Math.min(cat.depth, 4)}`] || '') : ''}`.trim()}
                                                >
                                                    {hasChildren ? (
                                                        <button
                                                            type="button"
                                                            className={styles.collapseBtn}
                                                            onClick={() => toggleCollapse(cat.documentId)}
                                                            aria-label={cat.isExpanded ? `بستن زیرمجموعه ${cat.name}` : `باز کردن زیرمجموعه ${cat.name}`}
                                                        >
                                                            {cat.isExpanded ? <ChevronDown size={14} /> : <ChevronLeft size={14} />}
                                                        </button>
                                                    ) : cat.depth > 0 ? (
                                                        <span className={styles.treeSpacer} aria-hidden="true">
                                                            <CornerDownLeft size={14} />
                                                        </span>
                                                    ) : (
                                                        <span className={styles.treeSpacer} aria-hidden="true" />
                                                    )}

                                                    <div className={styles.nameTextWrap}>
                                                        <span className={styles.nameTitle}>{cat.name}</span>
                                                        {hasChildren && (
                                                            <span className={styles.subCountPill}>
                                                                {new Intl.NumberFormat('fa-IR').format(cat.childCount)} زیر‌دسته
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                            </td>

                                            <td data-label="اسلاگ">
                                                <span className={styles.slugText}>{cat.slug}</span>
                                            </td>

                                            <td data-label="نوع">
                                                <div className={styles.parentCell}>
                                                    <AdminBadge variant={cat.parentDocumentId ? 'info' : 'default'}>
                                                        {cat.parentDocumentId ? 'زیر‌دسته' : 'دستهٔ اصلی'}
                                                    </AdminBadge>

                                                </div>
                                            </td>

                                            <td data-label="محصولات" className={styles.numericCell}>
                                                {new Intl.NumberFormat('fa-IR').format(cat.productsCount || 0)}
                                            </td>

                                            <td data-label="وضعیت">
                                                <AdminBadge variant={isPublished ? 'success' : 'warning'}>
                                                    {isPublished ? 'منتشر شده' : 'پیش‌نویس'}
                                                </AdminBadge>
                                            </td>

                                            <td data-label="انتشار">
                                                <label className={styles.toggleLabel} title="تغییر وضعیت انتشار">
                                                    <input
                                                        type="checkbox"
                                                        className={styles.toggleInput}
                                                        checked={isPublished}
                                                        disabled={!!loadingToggle[cat.documentId]}
                                                        onChange={() => handleTogglePublish(cat)}
                                                        aria-label={`تاگل انتشار ${cat.name}`}
                                                    />
                                                    <span className={styles.toggleTrack} />
                                                </label>
                                            </td>

                                            <td className={styles.mobileActionsCell}>
                                                <div className={styles.rowActions}>
                                                    <AdminButton
                                                        variant="secondary"
                                                        size="sm"
                                                        icon={FolderPlus}
                                                        onClick={() => openCreateSubcategory(cat)}
                                                        title={`افزودن زیر‌دسته برای ${cat.name}`}
                                                    >
                                                        زیر‌دسته
                                                    </AdminButton>
                                                    <AdminButton
                                                        variant="edit"
                                                        size="sm"
                                                        icon={Pencil}
                                                        onClick={() => openEditModal(cat)}
                                                        title={`ویرایش ${cat.name}`}
                                                    >
                                                        ویرایش
                                                    </AdminButton>
                                                    <AdminButton
                                                        variant="delete"
                                                        size="sm"
                                                        icon={Trash2}
                                                        onClick={() => setDeleteTarget(cat)}
                                                        title={`حذف ${cat.name}`}
                                                    >
                                                        حذف
                                                    </AdminButton>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </AdminTable>
                        )}
                    </>
                ) : (
                    <CategoryOrganizeBoard
                        categories={effectiveCategories}
                        tree={filteredTree}
                        searchQuery={searchQuery}
                        pendingIds={pendingIds}
                        pendingCount={pendingCount}
                        savingChanges={savingChanges}
                        collapsedIds={effectiveCollapsed}
                        onToggleCollapse={toggleCollapse}
                        onExpandAll={expandAll}
                        onCollapseAll={collapseAll}
                        onStageMove={handleStageMove}
                        onSaveChanges={handleSaveChanges}
                        onCancelChanges={handleCancelChanges}
                        onAddSubcategory={openCreateSubcategory}
                        onEdit={openEditModal}
                        onDelete={setDeleteTarget}
                        onCreateRoot={openCreateRoot}
                        onToast={toast}
                    />
                )}
            </AdminTableContainer>

            <CategoryFormModal
                isOpen={modalOpen}
                onClose={() => setModalOpen(false)}
                category={editingCategory}
                defaultParentId={defaultParentId}
                allCategories={activeTab === 'organize' ? effectiveCategories : categories}
                onSaved={handleSavedCategory}
                onToast={toast}
            />

            <AdminConfirmDialog
                isOpen={Boolean(deleteTarget)}
                onClose={() => !deleteLoading && setDeleteTarget(null)}
                onConfirm={handleConfirmDelete}
                title="حذف دسته‌بندی"
                message={deleteWarningMessage}
                confirmLabel={deleteLoading ? 'در حال حذف...' : 'بله، حذف کن'}
                cancelLabel="انصراف"
                variant="danger"
                loading={deleteLoading}
            />

            <AdminConfirmDialog
                isOpen={Boolean(pendingTabSwitch)}
                onClose={() => setPendingTabSwitch(null)}
                onConfirm={confirmTabSwitchDiscard}
                title="تغییرات ذخیره نشده"
                message="تغییرات مرتب‌سازی و ساختار هنوز ذخیره نشده‌اند. با تغییر تب، این تغییرات لغو می‌شوند. ادامه می‌دهید؟"
                confirmLabel="بله، تغییرات را لغو کن"
                cancelLabel="ماندن در همین صفحه"
                variant="danger"
            />

            <AdminToastViewport toasts={toasts} onDismiss={dismiss} />
        </>
    );
}
