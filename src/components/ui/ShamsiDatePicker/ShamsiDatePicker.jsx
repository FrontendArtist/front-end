'use client';

/**
 * @file src/components/ui/ShamsiDatePicker/ShamsiDatePicker.jsx
 * @description انتخابگر تاریخ شمسی سبک و قابل استفادهٔ مجدد (مبتنی بر تقویم تهران و خروجی میلادی YYYY-MM-DD).
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import {
    SHAMSI_MONTH_NAMES,
    SHAMSI_WEEKDAY_SHORT,
    formatShamsiNumeric,
    gregorianToShamsi,
    gregorianYmdToShamsiParts,
    shamsiFirstWeekdayIndex,
    shamsiMonthLength,
    shamsiPartsToGregorianYmd,
    tehranGregorianParts,
    tehranTodayYmd,
    toPersianDigits,
} from '@/lib/shamsiCalendar';
import styles from './ShamsiDatePicker.module.scss';

function getInitialView(value) {
    const fromValue = gregorianYmdToShamsiParts(value);
    if (fromValue) return { jy: fromValue.jy, jm: fromValue.jm };
    const tehran = tehranGregorianParts();
    const today = gregorianToShamsi(tehran.gy, tehran.gm, tehran.gd);
    return { jy: today.jy, jm: today.jm };
}

export default function ShamsiDatePicker({
    id,
    value = '',
    onChange,
    placeholder = 'انتخاب تاریخ',
    ariaLabel,
    disabled = false,
    size = 'sm',
    align = 'start',
    minDate = '',
    maxDate = '',
    className = '',
}) {
    const [isOpen, setIsOpen] = useState(false);
    const [showMonths, setShowMonths] = useState(false);
    const [view, setView] = useState(() => getInitialView(value));
    const containerRef = useRef(null);

    const todayYmd = useMemo(() => tehranTodayYmd(), [isOpen]);
    const displayText = useMemo(() => formatShamsiNumeric(value), [value]);

    useEffect(() => {
        if (!isOpen) return undefined;

        const handleOutside = (event) => {
            if (containerRef.current && !containerRef.current.contains(event.target)) {
                setIsOpen(false);
                setShowMonths(false);
            }
        };

        const handleKeyDown = (event) => {
            if (event.key === 'Escape') {
                setIsOpen(false);
                setShowMonths(false);
            }
        };

        document.addEventListener('mousedown', handleOutside);
        document.addEventListener('touchstart', handleOutside);
        document.addEventListener('keydown', handleKeyDown);

        return () => {
            document.removeEventListener('mousedown', handleOutside);
            document.removeEventListener('touchstart', handleOutside);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [isOpen]);

    const toggleOpen = () => {
        if (disabled) return;
        setIsOpen((prev) => {
            const next = !prev;
            if (next) {
                setView(getInitialView(value));
                setShowMonths(false);
            }
            return next;
        });
    };

    const shiftMonth = (delta) => {
        setView((prev) => {
            let nextMonth = prev.jm + delta;
            let nextYear = prev.jy;
            if (nextMonth < 1) {
                nextMonth = 12;
                nextYear -= 1;
            } else if (nextMonth > 12) {
                nextMonth = 1;
                nextYear += 1;
            }
            return { jy: nextYear, jm: nextMonth };
        });
    };

    const shiftYear = (delta) => {
        setView((prev) => ({ ...prev, jy: prev.jy + delta }));
    };

    const isDateOutOfBounds = (ymd) => {
        if (minDate && ymd < minDate) return true;
        if (maxDate && ymd > maxDate) return true;
        return false;
    };

    const handleSelectYmd = (ymd) => {
        if (isDateOutOfBounds(ymd)) return;
        if (onChange) onChange(ymd);
        setIsOpen(false);
        setShowMonths(false);
    };

    const handleSelectToday = () => {
        if (isDateOutOfBounds(todayYmd)) return;
        if (onChange) onChange(todayYmd);
        setIsOpen(false);
        setShowMonths(false);
    };

    const calendarCells = useMemo(() => {
        const leadingEmpty = shamsiFirstWeekdayIndex(view.jy, view.jm);
        const daysInMonth = shamsiMonthLength(view.jy, view.jm);
        const cells = [];

        for (let i = 0; i < leadingEmpty; i += 1) {
            cells.push({ key: `empty-${i}`, empty: true });
        }

        for (let day = 1; day <= daysInMonth; day += 1) {
            const ymd = shamsiPartsToGregorianYmd(view.jy, view.jm, day);
            cells.push({
                key: ymd,
                day,
                ymd,
                empty: false,
                isSelected: Boolean(value) && ymd === value,
                isToday: ymd === todayYmd,
                isDisabled: isDateOutOfBounds(ymd),
            });
        }

        return cells;
    }, [maxDate, minDate, todayYmd, value, view.jm, view.jy]);

    return (
        <div
            ref={containerRef}
            className={`${styles.picker} ${className}`.trim()}
        >
            <button
                id={id}
                type="button"
                className={`${styles.trigger} ${size === 'md' ? styles['trigger--md'] : styles['trigger--sm']} ${isOpen ? styles['trigger--open'] : ''}`.trim()}
                onClick={toggleOpen}
                disabled={disabled}
                aria-haspopup="dialog"
                aria-expanded={isOpen}
                aria-label={ariaLabel || placeholder}
            >
                <Calendar size={14} className={styles.triggerIcon} aria-hidden="true" />
                <span className={displayText ? styles.triggerValue : styles.triggerPlaceholder}>
                    {displayText || placeholder}
                </span>
            </button>

            {isOpen && (
                <div
                    role="dialog"
                    aria-label={ariaLabel || 'تقویم شمسی'}
                    className={`${styles.popover} ${align === 'end' ? styles['popover--end'] : styles['popover--start']}`.trim()}
                >
                    <div className={styles.header}>
                        <button
                            type="button"
                            className={styles.navBtn}
                            onClick={() => (showMonths ? shiftYear(-1) : shiftMonth(-1))}
                            aria-label={showMonths ? 'سال قبل' : 'ماه قبل'}
                            title={showMonths ? 'سال قبل' : 'ماه قبل'}
                        >
                            <ChevronRight size={15} aria-hidden="true" />
                        </button>

                        <button
                            type="button"
                            className={styles.monthYearBtn}
                            onClick={() => setShowMonths((prev) => !prev)}
                            title={showMonths ? 'بازگشت به روزها' : 'انتخاب سریع ماه'}
                        >
                            {showMonths
                                ? toPersianDigits(view.jy)
                                : `${SHAMSI_MONTH_NAMES[view.jm - 1]} ${toPersianDigits(view.jy)}`}
                        </button>

                        <button
                            type="button"
                            className={styles.navBtn}
                            onClick={() => (showMonths ? shiftYear(1) : shiftMonth(1))}
                            aria-label={showMonths ? 'سال بعد' : 'ماه بعد'}
                            title={showMonths ? 'سال بعد' : 'ماه بعد'}
                        >
                            <ChevronLeft size={15} aria-hidden="true" />
                        </button>
                    </div>

                    {showMonths ? (
                        <div className={styles.monthsGrid}>
                            {SHAMSI_MONTH_NAMES.map((name, idx) => {
                                const monthNum = idx + 1;
                                const isActiveMonth = monthNum === view.jm;
                                return (
                                    <button
                                        key={name}
                                        type="button"
                                        className={`${styles.monthCell} ${isActiveMonth ? styles['monthCell--active'] : ''}`.trim()}
                                        onClick={() => {
                                            setView((prev) => ({ ...prev, jm: monthNum }));
                                            setShowMonths(false);
                                        }}
                                    >
                                        {name}
                                    </button>
                                );
                            })}
                        </div>
                    ) : (
                        <>
                            <div className={styles.weekdays} aria-hidden="true">
                                {SHAMSI_WEEKDAY_SHORT.map((dayName) => (
                                    <span key={dayName} className={styles.weekday}>
                                        {dayName}
                                    </span>
                                ))}
                            </div>

                            <div className={styles.daysGrid}>
                                {calendarCells.map((cell) => {
                                    if (cell.empty) {
                                        return <span key={cell.key} className={styles.emptyCell} aria-hidden="true" />;
                                    }

                                    return (
                                        <button
                                            key={cell.key}
                                            type="button"
                                            disabled={cell.isDisabled}
                                            onClick={() => handleSelectYmd(cell.ymd)}
                                            className={[
                                                styles.dayCell,
                                                cell.isToday ? styles['dayCell--today'] : '',
                                                cell.isSelected ? styles['dayCell--selected'] : '',
                                            ]
                                                .filter(Boolean)
                                                .join(' ')}
                                            aria-pressed={cell.isSelected}
                                        >
                                            {toPersianDigits(cell.day)}
                                        </button>
                                    );
                                })}
                            </div>
                        </>
                    )}

                    <div className={styles.footer}>
                        <button
                            type="button"
                            className={styles.todayBtn}
                            onClick={handleSelectToday}
                            disabled={isDateOutOfBounds(todayYmd)}
                        >
                            امروز
                        </button>
                        <button
                            type="button"
                            className={styles.closeBtn}
                            onClick={() => {
                                setIsOpen(false);
                                setShowMonths(false);
                            }}
                        >
                            بستن
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
