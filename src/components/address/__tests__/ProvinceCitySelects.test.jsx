import { useState } from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import ProvinceCitySelects, { resolveOfficialPair, localitySubmitError, LOCALITY_UNRESOLVED_MESSAGE } from '../ProvinceCitySelects';

const LOCALITIES = {
    data: [
        {
            name: 'تهران',
            cities: [
                { documentId: 'city-tehran', name: 'تهران' },
                { documentId: 'city-rey', name: 'ری' },
            ],
        },
        {
            name: 'اصفهان',
            cities: [
                { documentId: 'city-isfahan', name: 'اصفهان' },
                { documentId: 'city-kashan', name: 'کاشان' },
            ],
        },
    ],
};

function Harness({ initial = { province: '', city: '', cityLink: null }, onChange }) {
    const [value, setValue] = useState(initial);
    const handleChange = (next) => {
        setValue(next);
        if (onChange) onChange(next);
    };
    return (
        <ProvinceCitySelects
            province={value.province}
            city={value.city}
            cityLink={value.cityLink}
            onChange={handleChange}
        />
    );
}

describe('resolveOfficialPair', () => {
    test('شناسه قبلی نامرتبط را با شناسه رسمی همان شهر تطبیق می‌دهد', () => {
        expect(resolveOfficialPair(LOCALITIES.data, 'تهران', 'ری', 'city-tehran'))
            .toEqual({ province: 'تهران', city: 'ری', cityLink: 'city-rey' });
    });

    test('نام مبهم بدون شناسه معتبر رد می‌شود و شناسه صریح معتبر حفظ می‌شود', () => {
        const rows = [{ name: 'تهران', cities: [
            { name: 'ری', documentId: 'one' },
            { name: 'ری', documentId: 'two' },
        ] }];
        const ambiguous = resolveOfficialPair(rows, 'تهران', 'ری');
        expect(ambiguous.cityLink).toBeNull();
        expect(localitySubmitError({ status: 'ready', ...ambiguous })).toBe(LOCALITY_UNRESOLVED_MESSAGE);
        expect(resolveOfficialPair(rows, 'تهران', 'ری', 'unknown').cityLink).toBeNull();
        expect(resolveOfficialPair(rows, 'تهران', 'ری', 'two').cityLink).toBe('two');
    });

    test('شهر بدون شناسه رسمی قابل ثبت نیست', () => {
        const result = resolveOfficialPair([{ name: 'تهران', cities: ['ری'] }], 'تهران', 'ری');
        expect(localitySubmitError({ status: 'ready', ...result })).toBe(LOCALITY_UNRESOLVED_MESSAGE);
    });

    test('تکرار همان شناسه رسمی ابهام ایجاد نمی‌کند', () => {
        const city = { name: 'ری', documentId: 'same-id' };
        expect(resolveOfficialPair([{ name: 'تهران', cities: [city, city] }], 'تهران', 'ری').cityLink)
            .toBe('same-id');
    });
    test('زوج رسمی را نگه می‌دارد و زوج ناموجود را خالی می‌کند', () => {
        expect(resolveOfficialPair(LOCALITIES.data, 'اصفهان', 'کاشان')).toEqual({
            province: 'اصفهان',
            city: 'کاشان',
            cityLink: 'city-kashan',
        });
        expect(resolveOfficialPair(LOCALITIES.data, 'اصفهان', 'تهران')).toEqual({
            province: 'اصفهان',
            city: '',
            cityLink: null,
        });
        expect(resolveOfficialPair(LOCALITIES.data, 'یزد', 'یزد')).toEqual({
            province: '',
            city: '',
            cityLink: null,
        });
    });
});

describe('ProvinceCitySelects', () => {
    beforeEach(() => {
        global.fetch = jest.fn().mockResolvedValue({
            ok: true,
            json: async () => LOCALITIES,
        });
    });

    afterEach(() => {
        delete global.fetch;
    });

    test('فهرست را یک‌بار می‌گیرد و شهر را با استان فیلتر می‌کند', async () => {
        const handleChange = jest.fn();
        render(<Harness onChange={handleChange} />);

        await waitFor(() => {
            expect(screen.getByLabelText(/استان/).disabled).toBe(false);
        });
        expect(global.fetch).toHaveBeenCalledTimes(1);
        expect(global.fetch).toHaveBeenCalledWith('/api/localities');

        fireEvent.change(screen.getByLabelText(/استان/), { target: { value: 'اصفهان' } });

        const city = screen.getByLabelText(/شهر/);
        expect(city.value).toBe('');
        expect(city.disabled).toBe(false);
        expect([...city.options].map((option) => option.value)).toEqual(['', 'اصفهان', 'کاشان']);

        fireEvent.change(city, { target: { value: 'کاشان' } });
        expect(city.value).toBe('کاشان');
        expect(handleChange).toHaveBeenLastCalledWith({
            province: 'اصفهان',
            city: 'کاشان',
            cityLink: 'city-kashan',
        });

        // قید سخت: شناسه شهر، حتی documentId، در متن صفحه نیاید و فقط نام دیده شود
        expect(screen.queryByText('city-kashan')).toBeNull();
        expect(document.body.textContent).not.toContain('city-kashan');
        expect(document.body.textContent).not.toContain('city-isfahan');

        fireEvent.change(screen.getByLabelText(/استان/), { target: { value: 'تهران' } });
        expect(screen.getByLabelText(/شهر/).value).toBe('');
        expect([...screen.getByLabelText(/شهر/).options].map((option) => option.value)).toEqual(['', 'تهران', 'ری']);
        expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    test('استان یا شهر ذخیره‌شدهٔ خارج از فهرست خالی می‌ماند', async () => {
        render(<Harness initial={{ province: 'یزد', city: 'یزد' }} />);

        await waitFor(() => {
            expect(screen.getByLabelText(/استان/).disabled).toBe(false);
        });
        expect(screen.getByLabelText(/استان/).value).toBe('');
        expect(screen.getByLabelText(/شهر/).value).toBe('');
        expect(screen.getByLabelText(/شهر/).disabled).toBe(true);
    });
});
