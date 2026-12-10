import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import ShamsiDatePicker from '../ShamsiDatePicker';

describe('ShamsiDatePicker', () => {
    it('displays formatted Shamsi date for a Gregorian value and emits Gregorian YYYY-MM-DD on selection', () => {
        const handleChange = jest.fn();
        render(
            <div>
                <button type="button">بیرون</button>
                <ShamsiDatePicker
                    id="from-date"
                    ariaLabel="از تاریخ"
                    value="2026-12-09"
                    onChange={handleChange}
                />
            </div>,
        );

        const trigger = screen.getByRole('button', { name: 'از تاریخ' });
        expect(trigger).toHaveTextContent('۱۴۰۵/۰۹/۱۸');

        fireEvent.click(trigger);
        expect(screen.getByRole('dialog', { name: 'از تاریخ' })).toBeInTheDocument();
        expect(screen.getByText('آذر ۱۴۰۵')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: '۱' }));
        expect(handleChange).toHaveBeenCalledWith('2026-11-22');
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('closes on Escape key and outside click, and supports month jump', () => {
        const handleChange = jest.fn();
        render(
            <div>
                <button type="button">بیرون</button>
                <ShamsiDatePicker
                    ariaLabel="تا تاریخ"
                    value="2026-12-09"
                    onChange={handleChange}
                />
            </div>,
        );

        const trigger = screen.getByRole('button', { name: 'تا تاریخ' });

        fireEvent.click(trigger);
        expect(screen.getByRole('dialog')).toBeInTheDocument();

        fireEvent.keyDown(document, { key: 'Escape' });
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

        fireEvent.click(trigger);
        expect(screen.getByRole('dialog')).toBeInTheDocument();

        fireEvent.click(screen.getByText('آذر ۱۴۰۵'));
        fireEvent.click(screen.getByRole('button', { name: 'فروردین' }));
        expect(screen.getByText('فروردین ۱۴۰۵')).toBeInTheDocument();

        fireEvent.mouseDown(screen.getByRole('button', { name: 'بیرون' }));
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
});
