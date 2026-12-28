'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Check } from 'lucide-react';
import styles from './AdminSelect.module.scss';

const DROPDOWN_OFFSET = 6;
const VIEWPORT_PADDING = 8;
const PREFERRED_DROPDOWN_HEIGHT = 260;
const MIN_DROPDOWN_HEIGHT = 120;

export default function AdminSelect({
    value,
    onChange,
    options = [],
    placeholder = 'انتخاب کنید...',
    icon = null,
    className = '',
    ariaLabel = 'انتخاب گزینه',
    disabled = false,
    id = undefined,
    dataTestId = undefined,
}) {
    const [isOpen, setIsOpen] = useState(false);
    const [focusedIndex, setFocusedIndex] = useState(-1);
    const [dropdownStyle, setDropdownStyle] = useState(null);
    const [openUpward, setOpenUpward] = useState(false);
    const containerRef = useRef(null);
    const triggerRef = useRef(null);
    const dropdownRef = useRef(null);

    const selectedOption = options.find((opt) => opt.value === value);

    const updateDropdownPosition = useCallback(() => {
        const trigger = triggerRef.current;
        if (!trigger || typeof window === 'undefined') return;

        const rect = trigger.getBoundingClientRect();
        const viewportWidth = document.documentElement?.clientWidth || window.innerWidth;
        const viewportHeight = document.documentElement?.clientHeight || window.innerHeight;
        const spaceBelow = viewportHeight - rect.bottom - VIEWPORT_PADDING - DROPDOWN_OFFSET;
        const spaceAbove = rect.top - VIEWPORT_PADDING - DROPDOWN_OFFSET;
        const shouldOpenUp = spaceBelow < 220 && spaceAbove > spaceBelow;
        const availableSpace = shouldOpenUp ? spaceAbove : spaceBelow;
        const maxHeight = Math.max(
            MIN_DROPDOWN_HEIGHT,
            Math.min(PREFERRED_DROPDOWN_HEIGHT, availableSpace),
        );

        const maxAllowedWidth = Math.max(175, viewportWidth - VIEWPORT_PADDING * 2);
        const right = Math.max(VIEWPORT_PADDING, viewportWidth - rect.right);
        const maxWidthFromRightEdge = Math.max(175, viewportWidth - right - VIEWPORT_PADDING);
        const maxWidth = Math.min(Math.max(rect.width, 360), maxAllowedWidth, maxWidthFromRightEdge);
        const minWidth = Math.min(Math.max(rect.width, 175), maxWidth);

        setOpenUpward(shouldOpenUp);
        setDropdownStyle({
            position: 'fixed',
            right: `${right}px`,
            minWidth: `${minWidth}px`,
            maxWidth: `${maxWidth}px`,
            maxHeight: `${maxHeight}px`,
            ...(shouldOpenUp
                ? { bottom: `${viewportHeight - rect.top + DROPDOWN_OFFSET}px`, top: 'auto' }
                : { top: `${rect.bottom + DROPDOWN_OFFSET}px`, bottom: 'auto' }),
        });
    }, []);

    // محاسبهٔ موقعیت شناور و بستن دراپ‌داون در کلیک خارج از کامپوننت
    useEffect(() => {
        if (!isOpen) return;

        updateDropdownPosition();

        const handleClickOutside = (event) => {
            const target = event.target;
            if (
                containerRef.current?.contains(target)
                || dropdownRef.current?.contains(target)
            ) {
                return;
            }
            setIsOpen(false);
        };

        const handleViewportChange = (event) => {
            if (event?.type === 'scroll' && dropdownRef.current?.contains(event.target)) {
                return;
            }
            updateDropdownPosition();
        };

        document.addEventListener('mousedown', handleClickOutside);
        document.addEventListener('touchstart', handleClickOutside);
        window.addEventListener('resize', handleViewportChange);
        window.addEventListener('scroll', handleViewportChange, true);

        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            document.removeEventListener('touchstart', handleClickOutside);
            window.removeEventListener('resize', handleViewportChange);
            window.removeEventListener('scroll', handleViewportChange, true);
        };
    }, [isOpen, updateDropdownPosition]);

    // بستن با Escape و جابجایی با کیبورد
    const handleKeyDown = (e) => {
        if (disabled) return;

        if (e.key === 'Escape') {
            if (isOpen) {
                e.stopPropagation();
                setIsOpen(false);
            }
            return;
        }

        if (!isOpen) {
            if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                setIsOpen(true);
                setFocusedIndex(options.findIndex((opt) => opt.value === value));
            }
            return;
        }

        if (e.key === 'ArrowDown') {
            e.preventDefault();
            setFocusedIndex((prev) => (prev < options.length - 1 ? prev + 1 : 0));
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setFocusedIndex((prev) => (prev > 0 ? prev - 1 : options.length - 1));
        } else if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            if (focusedIndex >= 0 && focusedIndex < options.length) {
                handleSelect(options[focusedIndex].value);
            }
        } else if (e.key === 'Tab') {
            setIsOpen(false);
        }
    };

    const handleSelect = (val) => {
        if (onChange) {
            onChange(val);
        }
        setIsOpen(false);
    };

    const toggleOpen = () => {
        if (disabled) return;
        if (!isOpen) {
            updateDropdownPosition();
            setFocusedIndex(options.findIndex((opt) => opt.value === value));
        }
        setIsOpen((prev) => !prev);
    };

    const dropdownNode = isOpen ? (
        <div
            ref={dropdownRef}
            className={`${styles.dropdown} ${openUpward ? styles['dropdown--upward'] : ''}`}
            style={dropdownStyle || undefined}
            role="listbox"
            aria-label={ariaLabel}
            dir="rtl"
        >
            {options.map((option, idx) => {
                const isSelected = option.value === value;
                const isFocused = idx === focusedIndex;

                return (
                    <button
                        key={option.value}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        className={`${styles.option} ${
                            isSelected ? styles['option--selected'] : ''
                        } ${isFocused ? styles['option--focused'] : ''}`}
                        onClick={() => handleSelect(option.value)}
                        onMouseEnter={() => setFocusedIndex(idx)}
                    >
                        <div className={styles.optionContent}>
                            {option.icon && (
                                <span className={styles.prefixIcon}>{option.icon}</span>
                            )}
                            <span>{option.label}</span>
                        </div>
                        {isSelected && (
                            <Check size={16} className={styles.checkIcon} />
                        )}
                    </button>
                );
            })}
        </div>
    ) : null;

    return (
        <div
            ref={containerRef}
            className={`${styles.selectWrapper} ${className}`}
            onKeyDown={handleKeyDown}
        >
            <button
                ref={triggerRef}
                id={id}
                type="button"
                data-testid={dataTestId}
                className={`${styles.trigger} ${isOpen ? styles['trigger--open'] : ''}`}
                onClick={toggleOpen}
                disabled={disabled}
                aria-haspopup="listbox"
                aria-expanded={isOpen}
                aria-label={ariaLabel}
            >
                <div className={styles.triggerContent}>
                    {icon && <span className={styles.prefixIcon}>{icon}</span>}
                    <span className={styles.triggerLabel}>
                        {selectedOption ? selectedOption.label : placeholder}
                    </span>
                </div>
                <ChevronDown
                    size={16}
                    className={`${styles.chevron} ${isOpen ? styles['chevron--open'] : ''}`}
                />
            </button>

            {dropdownNode && (typeof document !== 'undefined'
                ? createPortal(dropdownNode, document.body)
                : dropdownNode)}
        </div>
    );
}

