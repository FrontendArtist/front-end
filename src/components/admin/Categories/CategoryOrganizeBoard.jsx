'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
    AlertCircle,
    ChevronDown,
    ChevronLeft,
    FolderPlus,
    FolderTree,
    FolderUp,
    GripVertical,
    Image as ImageIcon,
    Info,
    Pencil,
    Plus,
    RotateCcw,
    Save,
    Trash2,
} from 'lucide-react';
import AdminButton from '../Shared/AdminButton';
import AdminBadge from '../Shared/AdminBadge';
import AdminCard from '../Shared/AdminCard';
import { AdminEmptyState } from '../Shared/AdminStates';
import { STRAPI_API_URL } from '@/lib/api';
import { canMoveCategory } from '@/lib/admin/categoryTreeUtils';
import styles from './Categories.module.scss';

const ROOT_DROP_ID = '__ROOT__';

function resolveImageUrl(url) {
    if (!url) return null;
    return url.startsWith('http') ? url : `${STRAPI_API_URL}${url}`;
}

export default function CategoryOrganizeBoard({
    categories = [],
    tree = [],
    searchQuery = '',
    pendingIds = new Set(),
    pendingCount = 0,
    savingChanges = false,
    collapsedIds,
    onToggleCollapse,
    onExpandAll,
    onCollapseAll,
    onStageMove,
    onSaveChanges,
    onCancelChanges,
    onAddSubcategory,
    onEdit,
    onDelete,
    onCreateRoot,
    onToast,
}) {
    const [draggedId, setDraggedId] = useState(null);
    const [dropTargetId, setDropTargetId] = useState(null);
    const [pointerDragPos, setPointerDragPos] = useState(null);

    const draggedIdRef = useRef(null);
    const dropTargetRef = useRef(null);
    const categoriesRef = useRef(categories);
    const cleanupPointerRef = useRef(null);

    useEffect(() => {
        categoriesRef.current = categories;
    }, [categories]);

    const updateDraggedId = useCallback((val) => {
        draggedIdRef.current = val;
        setDraggedId(val);
    }, []);

    const updateDropTargetId = useCallback((val) => {
        dropTargetRef.current = val;
        setDropTargetId(val);
    }, []);

    const resetDragState = useCallback(() => {
        updateDraggedId(null);
        updateDropTargetId(null);
        setPointerDragPos(null);
        if (cleanupPointerRef.current) {
            cleanupPointerRef.current();
            cleanupPointerRef.current = null;
        }
    }, [updateDraggedId, updateDropTargetId]);

    useEffect(() => () => {
        if (cleanupPointerRef.current) {
            cleanupPointerRef.current();
            cleanupPointerRef.current = null;
        }
    }, []);

    const draggedCategory = draggedId
        ? categories.find((c) => c.documentId === draggedId)
        : null;

    const findTargetFromPoint = useCallback((clientX, clientY, activeId) => {
        if (typeof document.elementsFromPoint !== 'function') return null;
        const elements = document.elementsFromPoint(clientX, clientY);
        for (const el of elements) {
            if (!(el instanceof Element)) continue;
            const rootZone = el.closest('[data-drop-root="true"]');
            if (rootZone) {
                const check = canMoveCategory(categoriesRef.current, activeId, null);
                return check.allowed ? ROOT_DROP_ID : null;
            }
            const catNode = el.closest('[data-drop-category-id]');
            if (catNode) {
                const targetId = catNode.getAttribute('data-drop-category-id');
                if (!targetId || targetId === activeId) continue;
                const check = canMoveCategory(categoriesRef.current, activeId, targetId);
                if (check.allowed || check.reason === 'circular') {
                    return targetId;
                }
                return null;
            }
        }
        return null;
    }, []);

    const startTouchDrag = (e, node) => {
        if (savingChanges) return;
        // ماوس از HTML5 Drag & Drop استفاده می‌کند؛ لمس و قلم با Pointer Events کار می‌کنند
        if (e.pointerType === 'mouse') return;

        e.preventDefault();
        e.stopPropagation();

        if (cleanupPointerRef.current) {
            cleanupPointerRef.current();
            cleanupPointerRef.current = null;
        }

        const activeId = node.documentId;
        updateDraggedId(activeId);
        updateDropTargetId(null);
        setPointerDragPos({ x: e.clientX, y: e.clientY });

        const handlePointerMove = (moveEvent) => {
            setPointerDragPos({ x: moveEvent.clientX, y: moveEvent.clientY });

            // اسکرول خودکار نرم هنگام رسیدن انگشت به لبهٔ بالا یا پایین صفحه
            if (typeof window !== 'undefined') {
                if (moveEvent.clientY < 80) {
                    window.scrollBy({ top: -12 });
                } else if (moveEvent.clientY > window.innerHeight - 80) {
                    window.scrollBy({ top: 12 });
                }
            }

            const nextTarget = findTargetFromPoint(moveEvent.clientX, moveEvent.clientY, activeId);
            updateDropTargetId(nextTarget);
        };

        const handleTouchMove = (touchEvent) => {
            if (touchEvent.cancelable) {
                touchEvent.preventDefault();
            }
        };

        const handlePointerEnd = () => {
            const finalTarget = dropTargetRef.current;
            const finalDragged = draggedIdRef.current;
            resetDragState();

            if (!finalDragged || !finalTarget) return;

            if (finalTarget === ROOT_DROP_ID) {
                const check = canMoveCategory(categoriesRef.current, finalDragged, null);
                if (check.allowed) {
                    onStageMove?.(finalDragged, null);
                }
                return;
            }

            const check = canMoveCategory(categoriesRef.current, finalDragged, finalTarget);
            if (check.allowed) {
                onStageMove?.(finalDragged, finalTarget);
            } else if (check.reason === 'circular') {
                onToast?.('نمی‌توان یک دسته‌بندی را داخل زیر‌دستهٔ خودش قرار داد', 'error');
            }
        };

        window.addEventListener('pointermove', handlePointerMove);
        window.addEventListener('pointerup', handlePointerEnd);
        window.addEventListener('pointercancel', handlePointerEnd);
        window.addEventListener('touchmove', handleTouchMove, { passive: false });

        cleanupPointerRef.current = () => {
            window.removeEventListener('pointermove', handlePointerMove);
            window.removeEventListener('pointerup', handlePointerEnd);
            window.removeEventListener('pointercancel', handlePointerEnd);
            window.removeEventListener('touchmove', handleTouchMove);
        };
    };

    const handleRootDragOver = (e) => {
        if (!draggedId) return;
        const check = canMoveCategory(categories, draggedId, null);
        if (check.allowed) {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            updateDropTargetId(ROOT_DROP_ID);
        }
    };

    const handleRootDrop = (e) => {
        e.preventDefault();
        const activeId = draggedId || e.dataTransfer.getData('text/plain');
        resetDragState();
        if (!activeId) return;
        const check = canMoveCategory(categories, activeId, null);
        if (check.allowed) {
            onStageMove?.(activeId, null);
        }
    };

    const renderNode = (node) => {
        const hasChildren = Array.isArray(node.children) && node.children.length > 0;
        const isCollapsed = collapsedIds.has(node.documentId);
        const isDragging = draggedId === node.documentId;
        const isModified = pendingIds.has(node.documentId);
        const imgUrl = resolveImageUrl(node.image?.url);

        const moveCheck = draggedId
            ? canMoveCategory(categories, draggedId, node.documentId)
            : null;
        const isDropHovered = dropTargetId === node.documentId && draggedId && draggedId !== node.documentId;
        const isValidTarget = isDropHovered && moveCheck?.allowed;
        const isInvalidTarget = isDropHovered && moveCheck && !moveCheck.allowed && moveCheck.reason === 'circular';

        return (
            <div key={node.documentId} className={styles.treeBranch}>
                <div
                    draggable={!savingChanges}
                    data-testid={`organize-node-${node.documentId}`}
                    data-drop-category-id={node.documentId}
                    onDragStart={(e) => {
                        e.stopPropagation();
                        updateDraggedId(node.documentId);
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', node.documentId);
                    }}
                    onDragEnd={() => resetDragState()}
                    onDragOver={(e) => {
                        e.stopPropagation();
                        const activeId = draggedId;
                        if (!activeId || activeId === node.documentId) return;
                        const check = canMoveCategory(categories, activeId, node.documentId);
                        if (check.allowed || check.reason === 'circular') {
                            e.preventDefault();
                            e.dataTransfer.dropEffect = check.allowed ? 'move' : 'none';
                            updateDropTargetId(node.documentId);
                        }
                    }}
                    onDragLeave={(e) => {
                        e.stopPropagation();
                        if (!e.currentTarget.contains(e.relatedTarget) && dropTargetId === node.documentId) {
                            updateDropTargetId(null);
                        }
                    }}
                    onDrop={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        const activeId = draggedId || e.dataTransfer.getData('text/plain');
                        resetDragState();
                        if (!activeId || activeId === node.documentId) return;
                        const check = canMoveCategory(categories, activeId, node.documentId);
                        if (check.allowed) {
                            onStageMove?.(activeId, node.documentId);
                        } else if (check.reason === 'circular') {
                            onToast?.('نمی‌توان یک دسته‌بندی را داخل زیر‌دستهٔ خودش قرار داد', 'error');
                        }
                    }}
                    className={[
                        styles.treeNode,
                        isDragging ? styles['treeNode--dragging'] : '',
                        isValidTarget ? styles['treeNode--dropValid'] : '',
                        isInvalidTarget ? styles['treeNode--dropInvalid'] : '',
                    ].filter(Boolean).join(' ')}
                >
                    <div className={styles.treeNodeMain}>
                        <button
                            type="button"
                            className={styles.dragHandle}
                            data-testid={`drag-handle-${node.documentId}`}
                            onPointerDown={(e) => startTouchDrag(e, node)}
                            disabled={savingChanges}
                            aria-label={`جابه‌جایی ${node.name}`}
                            title="بکشید و رها کنید"
                        >
                            <GripVertical size={18} aria-hidden="true" />
                        </button>

                        {hasChildren ? (
                            <button
                                type="button"
                                className={styles.collapseBtn}
                                onClick={() => onToggleCollapse(node.documentId)}
                                aria-label={isCollapsed ? `باز کردن زیرمجموعه ${node.name}` : `بستن زیرمجموعه ${node.name}`}
                            >
                                {isCollapsed ? <ChevronLeft size={14} /> : <ChevronDown size={14} />}
                            </button>
                        ) : (
                            <span className={styles.treeSpacer} aria-hidden="true">
                                <FolderTree size={14} />
                            </span>
                        )}

                        {imgUrl ? (
                            <img src={imgUrl} alt={node.name} className={styles.thumbnail} />
                        ) : (
                            <div className={styles.thumbnailPlaceholder}>
                                <ImageIcon size={16} aria-hidden="true" />
                            </div>
                        )}

                        <div className={styles.treeNodeInfo}>
                            <div className={styles.treeNodeTitleRow}>
                                <span className={styles.nameTitle}>{node.name}</span>
                                <AdminBadge variant={node.parentDocumentId ? 'info' : 'default'}>
                                    {node.parentDocumentId ? 'زیر‌دسته' : 'دستهٔ اصلی'}
                                </AdminBadge>
                                <AdminBadge variant={node.publishedAt ? 'success' : 'warning'}>
                                    {node.publishedAt ? 'منتشر شده' : 'پیش‌نویس'}
                                </AdminBadge>
                                {isModified && (
                                    <AdminBadge variant="warning">تغییر یافته</AdminBadge>
                                )}
                                {isValidTarget && (
                                    <span className={`${styles.dropFeedbackPill} ${styles['dropFeedbackPill--valid']}`}>
                                        رها کنید تا زیر‌دستهٔ «{node.name}» شود
                                    </span>
                                )}
                                {isInvalidTarget && (
                                    <span className={`${styles.dropFeedbackPill} ${styles['dropFeedbackPill--invalid']}`}>
                                        انتقال به زیرمجموعهٔ خود مجاز نیست
                                    </span>
                                )}
                            </div>
                            <div className={styles.treeNodeMeta}>
                                <span className={styles.slugText}>{node.slug}</span>
                                <span>
                                    {new Intl.NumberFormat('fa-IR').format(node.productsCount || 0)} محصول
                                </span>
                                {hasChildren && (
                                    <span>
                                        {new Intl.NumberFormat('fa-IR').format(node.children.length)} زیر‌دسته
                                    </span>
                                )}
                            </div>
                        </div>
                    </div>

                    <div className={styles.treeNodeActions}>
                        {node.parentDocumentId && (
                            <AdminButton
                                variant="ghost"
                                size="sm"
                                icon={FolderUp}
                                disabled={savingChanges}
                                onClick={() => onStageMove?.(node.documentId, null)}
                                title="تبدیل به دستهٔ اصلی"
                            >
                                انتقال به سطح اول
                            </AdminButton>
                        )}
                        <AdminButton
                            variant="secondary"
                            size="sm"
                            icon={FolderPlus}
                            disabled={savingChanges}
                            onClick={() => onAddSubcategory?.(node)}
                        >
                            زیر‌دسته
                        </AdminButton>
                        <AdminButton
                            variant="edit"
                            size="sm"
                            icon={Pencil}
                            disabled={savingChanges}
                            onClick={() => onEdit?.(node)}
                        >
                            ویرایش
                        </AdminButton>
                        <AdminButton
                            variant="delete"
                            size="sm"
                            icon={Trash2}
                            disabled={savingChanges}
                            onClick={() => onDelete?.(node)}
                        >
                            حذف
                        </AdminButton>
                    </div>
                </div>

                {hasChildren && !isCollapsed && (
                    <div className={styles.treeChildren}>
                        {node.children.map((child) => renderNode(child))}
                    </div>
                )}
            </div>
        );
    };

    const canDropToRoot = Boolean(draggedCategory?.parentDocumentId);

    return (
        <AdminCard
            className={styles.organizeCard}
            title="مرتب‌سازی و ساختار درختی"
            subtitle="دسته‌ها را بکشید و روی هم رها کنید، سپس تغییرات را ذخیره یا لغو نمایید."
            icon={FolderTree}
            actions={
                <div className={styles.treeControls}>
                    <AdminButton variant="ghost" size="sm" onClick={onExpandAll}>
                        باز کردن همه
                    </AdminButton>
                    <AdminButton variant="ghost" size="sm" onClick={onCollapseAll}>
                        بستن همه
                    </AdminButton>
                </div>
            }
        >
            <div className={styles.organizeWrap}>
                {pendingCount > 0 && (
                    <div className={styles.organizeActionBar} role="region" aria-label="تغییرات ذخیره نشده">
                        <div className={styles.organizeActionInfo}>
                            <AlertCircle size={18} aria-hidden="true" />
                            <span>
                                {new Intl.NumberFormat('fa-IR').format(pendingCount)} تغییر ساختار ذخیره نشده دارید
                            </span>
                        </div>
                        <div className={styles.organizeActionButtons}>
                            <AdminButton
                                variant="secondary"
                                size="sm"
                                icon={RotateCcw}
                                disabled={savingChanges}
                                onClick={onCancelChanges}
                            >
                                لغو تغییرات
                            </AdminButton>
                            <AdminButton
                                variant="primary"
                                size="sm"
                                icon={Save}
                                loading={savingChanges}
                                onClick={onSaveChanges}
                            >
                                ذخیره تغییرات
                            </AdminButton>
                        </div>
                    </div>
                )}

                <div className={styles.organizeHeaderBar}>
                    <p className={styles.organizeHint}>
                        <Info size={16} aria-hidden="true" />
                        <span>
                            در موبایل دستگیرهٔ کنار هر دسته را نگه دارید و روی دستهٔ مقصد یا کادر سطح اول بکشید. تغییرات پس از زدن «ذخیره تغییرات» ثبت می‌شوند.
                        </span>
                    </p>
                </div>

                <div
                    data-testid="root-drop-zone"
                    data-drop-root="true"
                    onDragOver={handleRootDragOver}
                    onDragLeave={(e) => {
                        if (!e.currentTarget.contains(e.relatedTarget) && dropTargetId === ROOT_DROP_ID) {
                            updateDropTargetId(null);
                        }
                    }}
                    onDrop={handleRootDrop}
                    className={[
                        styles.rootDropZone,
                        dropTargetId === ROOT_DROP_ID && canDropToRoot ? styles['rootDropZone--active'] : '',
                        draggedId && !canDropToRoot ? styles['rootDropZone--disabled'] : '',
                    ].filter(Boolean).join(' ')}
                >
                    <FolderUp size={18} aria-hidden="true" />
                    <span>
                        {draggedId && !canDropToRoot
                            ? 'این دسته‌بندی هم‌اکنون در سطح اول (دستهٔ اصلی) قرار دارد'
                            : 'رها کردن در اینجا برای تبدیل به دستهٔ اصلی (سطح اول)'}
                    </span>
                </div>

                {tree.length === 0 ? (
                    <AdminEmptyState
                        icon={FolderTree}
                        title={searchQuery ? 'دسته‌بندی با این مشخصات یافت نشد' : 'هنوز دسته‌بندی ثبت نشده است'}
                        description={searchQuery ? 'عبارت جستجو را تغییر دهید یا پاک کنید.' : 'اولین دسته‌بندی محصولات را بسازید.'}
                        action={!searchQuery && (
                            <AdminButton variant="primary" icon={Plus} onClick={onCreateRoot}>
                                ایجاد دسته‌بندی جدید
                            </AdminButton>
                        )}
                    />
                ) : (
                    <div className={styles.treeList}>
                        {tree.map((rootNode) => renderNode(rootNode))}
                    </div>
                )}
            </div>

            {pointerDragPos && draggedCategory && (
                <div
                    className={styles.floatingDragGhost}
                    style={{ left: pointerDragPos.x, top: pointerDragPos.y }}
                    aria-hidden="true"
                >
                    <GripVertical size={14} />
                    <span>{draggedCategory.name}</span>
                </div>
            )}
        </AdminCard>
    );
}
