'use client';

import styles from './SortControls.module.scss';

/**
 * @param {{
 * options: Array<{ value: string, label: string }>;
 * currentSort: string;
 * onSortChange: (value: string) => void;
 * className?: string;
 * }} props
 */
const SortControls = ({ options, currentSort, onSortChange, className = '' }) => {
  return (
    <div
      className={`${styles.sortControls}${className ? ` ${className}` : ''}`}
      role="group"
      aria-label="مرتب‌سازی محصولات"
    >
      {options.map((option) => {
        const isActive = currentSort === option.value;
        return (
          <button
            key={option.value}
            type="button"
            onClick={() => {
              if (!isActive) onSortChange(option.value);
            }}
            aria-pressed={isActive}
            className={isActive ? styles.active : ''}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
};

export default SortControls;
