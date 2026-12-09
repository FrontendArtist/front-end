'use client';

import React from 'react';
import { X } from 'lucide-react';
import styles from './AdminTabs.module.scss';

export function AdminTabs({
    tabs = [],
    activeTab,
    onChange,
    ariaLabel = 'تب‌ها',
    className = '',
}) {
    return (
        <div role="tablist" aria-label={ariaLabel} className={`${styles.tabs} ${className}`.trim()}>
            {tabs.map((tab) => {
                const isActive = tab.id === activeTab;
                return (
                    <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        className={`${styles.tab} ${isActive ? styles['tab--active'] : ''}`.trim()}
                        title={tab.hint || undefined}
                        onClick={() => onChange && onChange(tab.id)}
                    >
                        <span>{tab.label}</span>
                        {tab.count !== undefined && tab.count !== null && (
                            <span
                                className={`${styles.tab__count} ${tab.hot ? styles['tab__count--hot'] : ''}`.trim()}
                            >
                                {tab.count}
                            </span>
                        )}
                    </button>
                );
            })}
        </div>
    );
}

export function AdminFilterChips({ chips = [], className = '' }) {
    if (!chips.length) return null;

    return (
        <div className={`${styles.chips} ${className}`.trim()}>
            {chips.map((chip) => (
                <div
                    key={chip.id}
                    role={chip.onClick ? 'button' : undefined}
                    tabIndex={chip.onClick ? 0 : undefined}
                    onClick={chip.onClick}
                    onKeyDown={
                        chip.onClick
                            ? (e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    chip.onClick();
                                }
                            }
                            : undefined
                    }
                    className={`${styles.chip} ${chip.active ? styles['chip--active'] : ''}`.trim()}
                >
                    <span>{chip.label}</span>
                    {chip.onRemove && (
                        <button
                            type="button"
                            className={styles.chipRemove}
                            onClick={(e) => {
                                e.stopPropagation();
                                chip.onRemove();
                            }}
                            aria-label={`حذف فیلتر ${chip.label}`}
                        >
                            <X size={14} aria-hidden="true" />
                        </button>
                    )}
                </div>
            ))}
        </div>
    );
}

export default AdminTabs;
