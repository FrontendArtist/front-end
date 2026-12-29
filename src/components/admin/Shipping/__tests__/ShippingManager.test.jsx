import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { PermissionsProvider } from '@/context/PermissionsContext';
import * as client from '@/lib/admin/adminByeMoneyClient';
import ShippingManager from '../ShippingManager';

jest.mock('@/lib/admin/adminByeMoneyClient', () => ({
    listAdminShippingRegions: jest.fn(),
    listAdminShippingOrigins: jest.fn(),
    getAdminShippingOrigin: jest.fn(),
    createAdminShippingOrigin: jest.fn(),
    createAdminShippingRegion: jest.fn(),
    updateAdminShippingOrigin: jest.fn(),
    updateAdminShippingRegion: jest.fn(),
    setAdminShippingOriginStatus: jest.fn(),
    updateAdminShippingOriginSenderProfile: jest.fn(),
    getAdminShippingOriginSettings: jest.fn(),
    upsertAdminShippingOriginSettings: jest.fn(),
    listAdminGeographyProvinces: jest.fn(),
    listAdminGeographyProvinceCities: jest.fn(),
}));

const PROVINCE_MAZANDARAN_ID = '11111111-1111-1111-1111-111111111111';
const PROVINCE_GILAN_ID = '11111111-1111-1111-1111-222222222222';
const CITY_RAMSAR_ID = '22222222-2222-2222-2222-111111111111';
const CITY_RASHT_ID = '22222222-2222-2222-2222-222222222222';

const sampleRegions = [
    {
        id: 'reg-a',
        code: 'alpha',
        displayName: 'منطقه الف',
        isActive: true,
        originCount: 2,
        activeOriginCount: 1,
    },
    {
        id: 'reg-b',
        code: 'beta',
        displayName: 'منطقه ب',
        isActive: false,
        originCount: 0,
        activeOriginCount: 0,
    },
];

const sampleOrigins = [
    {
        id: 'orig-1',
        originId: 'alpha-one',
        displayName: 'مبدأ یک',
        regionId: 'reg-a',
        regionCode: 'alpha',
        regionDisplayName: 'منطقه الف',
        regionIsActive: true,
        isActive: true,
        hasSenderProfile: true,
        isSampleSenderProfile: false,
        hasPickupCoordinates: true,
        hasSettings: true,
        isOperational: true,
    },
    {
        id: 'orig-2',
        originId: 'alpha-two',
        displayName: 'مبدأ دو',
        regionId: 'reg-a',
        regionCode: 'alpha',
        regionDisplayName: 'منطقه الف',
        regionIsActive: true,
        isActive: false,
        hasSenderProfile: true,
        isSampleSenderProfile: true,
        hasPickupCoordinates: false,
        hasSettings: false,
        isOperational: false,
    },
];

const renderManager = (permissions = ['Courses.Manage']) => render(
    <PermissionsProvider initialPermissions={permissions}>
        <ShippingManager />
    </PermissionsProvider>,
);

describe('ShippingManager', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        client.listAdminShippingRegions.mockResolvedValue({ success: true, data: sampleRegions });
        client.listAdminShippingOrigins.mockResolvedValue({ success: true, data: sampleOrigins });
        client.listAdminGeographyProvinces.mockResolvedValue({
            success: true,
            data: [
                { id: PROVINCE_MAZANDARAN_ID, postexCode: 1, name: 'مازندران' },
                { id: PROVINCE_GILAN_ID, postexCode: 2, name: 'گیلان' },
            ],
        });
        client.listAdminGeographyProvinceCities.mockImplementation(({ provinceId }) => {
            if (provinceId === PROVINCE_MAZANDARAN_ID) {
                return Promise.resolve({
                    success: true,
                    data: [{ id: CITY_RAMSAR_ID, provinceId: PROVINCE_MAZANDARAN_ID, provincePostexCode: 1, postexCode: 12, name: 'رامسر' }],
                });
            }
            if (provinceId === PROVINCE_GILAN_ID) {
                return Promise.resolve({
                    success: true,
                    data: [{ id: CITY_RASHT_ID, provinceId: PROVINCE_GILAN_ID, provincePostexCode: 2, postexCode: 22, name: 'رشت' }],
                });
            }
            return Promise.resolve({ success: true, data: [] });
        });
        client.getAdminShippingOrigin.mockResolvedValue({
            success: true,
            data: {
                ...sampleOrigins[0],
                senderProfile: {
                    firstName: 'علی',
                    lastName: 'رضایی',
                    mobileNo: '09123456789',
                    telephoneNo: '01155223344',
                    companyName: null,
                    nationalCode: null,
                    address: 'خیابان امام، پلاک ۱۰',
                    cityId: 12,
                    cityName: 'رامسر',
                    internalCityId: CITY_RAMSAR_ID,
                    provinceId: PROVINCE_MAZANDARAN_ID,
                    provinceName: 'مازندران',
                    cityMatchStatus: 'Matched',
                    postCode: null,
                    lat: 36.9,
                    lon: 50.6,
                },
            },
        });
        client.getAdminShippingOriginSettings.mockResolvedValue({
            success: true,
            data: {
                originEntityId: 'orig-1',
                originId: 'alpha-one',
                costMode: 'Fixed',
                fixedAmountInNoor: 150000,
                freeShippingThresholdInNoor: null,
                packagingMode: 'Manual',
                packagingAmountInNoor: 15000,
                collectionType: 'courier_drop_off',
                courierCode: 'IR_POST',
                serviceType: 'EXPRESS',
            },
        });
    });

    test('renders origins tab by default with independent status badges and hasSettings', async () => {
        renderManager();

        expect(screen.getByLabelText('در حال بارگذاری')).toBeInTheDocument();

        expect(await screen.findByText('مبدأ یک')).toBeInTheDocument();
        expect(screen.getByText('مبدأ دو')).toBeInTheDocument();

        const firstRow = screen.getByText('مبدأ یک').closest('tr');
        expect(within(firstRow).getByText('فعال')).toBeInTheDocument();
        expect(within(firstRow).getByText('عملیاتی')).toBeInTheDocument();
        expect(within(firstRow).getByText('ثبت شده')).toBeInTheDocument();
        expect(within(firstRow).getByText('مختصات دارد')).toBeInTheDocument();
        expect(within(firstRow).getByText('دارای تنظیمات')).toBeInTheDocument();

        const secondRow = screen.getByText('مبدأ دو').closest('tr');
        expect(within(secondRow).getByText('غیرفعال')).toBeInTheDocument();
        expect(within(secondRow).getByText('غیرعملیاتی')).toBeInTheDocument();
        expect(within(secondRow).getByText('پروفایل نمونه')).toBeInTheDocument();
        expect(within(secondRow).getByText('بدون مختصات')).toBeInTheDocument();
        expect(within(secondRow).getByText('بدون تنظیمات')).toBeInTheDocument();
    });

    test('shows error state and retries loading', async () => {
        client.listAdminShippingOrigins.mockResolvedValueOnce({
            success: false,
            status: 502,
            error: 'خطا در ارتباط با سرور مالی.',
        });

        renderManager();

        expect(await screen.findByRole('alert')).toHaveTextContent('خطا در ارتباط با سرور مالی.');

        client.listAdminShippingOrigins.mockResolvedValueOnce({ success: true, data: sampleOrigins });
        fireEvent.click(screen.getByRole('button', { name: 'تلاش دوباره' }));

        expect(await screen.findByText('مبدأ یک')).toBeInTheDocument();
    });

    test('shows empty state when no origins exist', async () => {
        client.listAdminShippingOrigins.mockResolvedValue({ success: true, data: [] });
        renderManager();

        expect(await screen.findByText('هنوز مبدأ ارسالی ثبت نشده است')).toBeInTheDocument();
    });

    test('hides mutation actions when admin lacks Courses.Manage', async () => {
        renderManager([]);

        await screen.findByText('مبدأ یک');
        expect(screen.queryByRole('button', { name: 'ایجاد مبدأ' })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'فرستنده و تنظیمات' })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'ویرایش' })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'فعال‌سازی' })).not.toBeInTheDocument();
    });

    test('validates slug, keeps form values on server error, and creates origin on success', async () => {
        client.createAdminShippingOrigin.mockResolvedValueOnce({
            success: false,
            status: 409,
            error: 'این شناسهٔ مبدأ قبلاً ثبت شده است.',
        });

        renderManager();
        await screen.findByText('مبدأ یک');

        fireEvent.click(screen.getByRole('button', { name: 'ایجاد مبدأ' }));
        const dialog = screen.getByRole('dialog');

        fireEvent.change(within(dialog).getByLabelText(/شناسهٔ پایدار مبدأ/), { target: { value: 'BAD SLUG' } });
        fireEvent.change(within(dialog).getByLabelText(/عنوان نمایشی/), { target: { value: 'مبدأ تازه' } });
        fireEvent.click(within(dialog).getByRole('button', { name: 'انتخاب منطقهٔ ارسال' }));
        fireEvent.click(screen.getByRole('option', { name: 'منطقه الف' }));

        fireEvent.click(within(dialog).getByRole('button', { name: 'ایجاد مبدأ' }));
        expect(within(dialog).getByRole('alert')).toHaveTextContent('حروف کوچک انگلیسی');
        expect(client.createAdminShippingOrigin).not.toHaveBeenCalled();

        fireEvent.change(within(dialog).getByLabelText(/شناسهٔ پایدار مبدأ/), { target: { value: 'new-origin' } });
        fireEvent.click(within(dialog).getByRole('button', { name: 'ایجاد مبدأ' }));

        expect(await within(dialog).findByRole('alert')).toHaveTextContent('این شناسهٔ مبدأ قبلاً ثبت شده است.');
        expect(within(dialog).getByLabelText(/شناسهٔ پایدار مبدأ/)).toHaveValue('new-origin');
        expect(within(dialog).getByLabelText(/عنوان نمایشی/)).toHaveValue('مبدأ تازه');

        client.createAdminShippingOrigin.mockResolvedValueOnce({
            success: true,
            data: { id: 'orig-3', originId: 'new-origin', displayName: 'مبدأ تازه', regionId: 'reg-a', isActive: false },
        });
        fireEvent.click(within(dialog).getByRole('button', { name: 'ایجاد مبدأ' }));

        await waitFor(() => {
            expect(client.createAdminShippingOrigin).toHaveBeenLastCalledWith({
                originId: 'new-origin',
                displayName: 'مبدأ تازه',
                regionId: 'reg-a',
            });
            expect(client.listAdminShippingRegions).toHaveBeenCalledTimes(2);
            expect(client.listAdminShippingOrigins).toHaveBeenCalledTimes(2);
        });
    });

    test('edits origin using originId slug while preserving search filter', async () => {
        client.updateAdminShippingOrigin.mockResolvedValueOnce({
            success: true,
            data: { ...sampleOrigins[0], displayName: 'مبدأ یک جدید', regionId: 'reg-b' },
        });

        renderManager();
        await screen.findByText('مبدأ یک');

        const searchInput = screen.getByPlaceholderText('جستجو در نام، شناسه یا منطقه...');
        fireEvent.change(searchInput, { target: { value: 'alpha-one' } });
        expect(screen.queryByText('مبدأ دو')).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'ویرایش' }));
        const dialog = screen.getByRole('dialog');
        fireEvent.change(within(dialog).getByLabelText(/عنوان نمایشی/), { target: { value: 'مبدأ یک جدید' } });
        fireEvent.click(within(dialog).getByRole('button', { name: 'انتخاب منطقهٔ ارسال' }));
        fireEvent.click(screen.getByRole('option', { name: 'منطقه ب (غیرفعال)' }));
        fireEvent.click(within(dialog).getByRole('button', { name: 'ذخیرهٔ تغییرات' }));

        await waitFor(() => {
            expect(client.updateAdminShippingOrigin).toHaveBeenCalledWith({
                originId: 'alpha-one',
                displayName: 'مبدأ یک جدید',
                regionId: 'reg-b',
            });
            expect(searchInput).toHaveValue('alpha-one');
        });
    });

    test('shows 409 server error when activating origin fails', async () => {
        client.setAdminShippingOriginStatus.mockResolvedValueOnce({
            success: false,
            status: 409,
            code: 'ORIGIN_SENDER_SAMPLE_PROFILE',
            error: 'امکان فعال‌سازی مبدأ با پروفایل نمونه وجود ندارد.',
        });

        renderManager();
        await screen.findByText('مبدأ دو');

        const secondRow = screen.getByText('مبدأ دو').closest('tr');
        fireEvent.click(within(secondRow).getByRole('button', { name: 'فعال‌سازی' }));

        const dialog = screen.getByRole('dialog');
        fireEvent.click(within(dialog).getByRole('button', { name: 'فعال‌سازی' }));

        const alerts = await screen.findAllByRole('alert');
        expect(alerts.some((el) => el.textContent.includes('امکان فعال‌سازی مبدأ با پروفایل نمونه وجود ندارد.'))).toBe(true);
    });

    test('reports a saved activation with failed catalog synchronization', async () => {
        client.setAdminShippingOriginStatus.mockResolvedValueOnce({
            success: true,
            data: { ...sampleOrigins[1], isActive: true, catalogSyncSucceeded: false },
        });
        renderManager();
        const row = (await screen.findByText('مبدأ دو')).closest('tr');
        fireEvent.click(within(row).getByRole('button', { name: 'فعال‌سازی' }));
        const dialog = screen.getByRole('dialog');
        fireEvent.click(within(dialog).getByRole('button', { name: 'فعال‌سازی' }));

        expect(await screen.findByText(/مبدأ فعال شد، اما همگام‌سازی با فروشگاه انجام نشد/)).toBeInTheDocument();
        expect(screen.queryByText('مبدأ «مبدأ دو» فعال شد.')).not.toBeInTheDocument();
    });

    test('switches to regions tab and edits region using UUID id', async () => {
        client.updateAdminShippingRegion.mockResolvedValueOnce({
            success: true,
            data: { ...sampleRegions[0], displayName: 'منطقه الف ویرایش‌شده' },
        });

        renderManager();
        await screen.findByText('مبدأ یک');

        fireEvent.click(screen.getByRole('tab', { name: /مناطق ارسال/ }));
        expect(await screen.findByText('منطقه الف')).toBeInTheDocument();

        const regionRow = screen.getByText('منطقه الف').closest('tr');
        fireEvent.click(within(regionRow).getByRole('button', { name: 'ویرایش' }));

        const dialog = screen.getByRole('dialog');
        fireEvent.change(within(dialog).getByLabelText(/عنوان نمایشی/), { target: { value: 'منطقه الف ویرایش‌شده' } });
        fireEvent.click(within(dialog).getByRole('button', { name: 'ذخیرهٔ تغییرات' }));

        await waitFor(() => {
            expect(client.updateAdminShippingRegion).toHaveBeenCalledWith({
                regionId: 'reg-a',
                displayName: 'منطقه الف ویرایش‌شده',
                isActive: true,
            });
            expect(client.listAdminShippingRegions).toHaveBeenCalledTimes(2);
            expect(client.listAdminShippingOrigins).toHaveBeenCalledTimes(2);
        });
    });

    test('validates slug, preserves input on 409 duplicate, and creates new region in regions tab', async () => {
        client.createAdminShippingRegion.mockResolvedValueOnce({
            success: false,
            status: 409,
            code: 'REGION_ALREADY_EXISTS',
            error: 'منطقهٔ ارسال با این کد قبلاً ثبت شده است.',
        });

        renderManager();
        await screen.findByText('مبدأ یک');

        fireEvent.click(screen.getByRole('tab', { name: /مناطق ارسال/ }));
        expect(await screen.findByText('منطقه الف')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'ایجاد منطقه' }));
        const dialog = screen.getByRole('dialog');

        fireEvent.change(within(dialog).getByLabelText(/کد منطقه/), { target: { value: 'BAD CODE' } });
        fireEvent.change(within(dialog).getByLabelText(/عنوان نمایشی/), { target: { value: 'مرکز' } });
        fireEvent.click(within(dialog).getByRole('button', { name: 'ایجاد منطقه' }));
        expect(within(dialog).getByRole('alert')).toHaveTextContent('حروف کوچک انگلیسی');
        expect(client.createAdminShippingRegion).not.toHaveBeenCalled();

        fireEvent.change(within(dialog).getByLabelText(/کد منطقه/), { target: { value: 'central' } });
        fireEvent.click(within(dialog).getByRole('button', { name: 'ایجاد منطقه' }));

        expect(await within(dialog).findByRole('alert')).toHaveTextContent('منطقهٔ ارسال با این کد قبلاً ثبت شده است.');
        expect(within(dialog).getByLabelText(/کد منطقه/)).toHaveValue('central');
        expect(within(dialog).getByLabelText(/عنوان نمایشی/)).toHaveValue('مرکز');

        client.createAdminShippingRegion.mockResolvedValueOnce({
            success: true,
            data: { id: 'reg-c', code: 'central', displayName: 'مرکز', isActive: true, originCount: 0, activeOriginCount: 0 },
        });
        fireEvent.click(within(dialog).getByLabelText(/منطقه فعال باشد/));
        fireEvent.click(within(dialog).getByRole('button', { name: 'ایجاد منطقه' }));

        await waitFor(() => {
            expect(client.createAdminShippingRegion).toHaveBeenLastCalledWith({
                code: 'central',
                displayName: 'مرکز',
                isActive: true,
            });
            expect(client.listAdminShippingRegions).toHaveBeenCalledTimes(2);
            expect(client.listAdminShippingOrigins).toHaveBeenCalledTimes(2);
        });
    });

    test('hides create region button when admin lacks Courses.Manage', async () => {
        renderManager([]);
        await screen.findByText('مبدأ یک');

        fireEvent.click(screen.getByRole('tab', { name: /مناطق ارسال/ }));
        await screen.findByText('منطقه الف');
        expect(screen.queryByRole('button', { name: 'ایجاد منطقه' })).not.toBeInTheDocument();
    });

    test('handles ORIGIN_SETTING_NOT_FOUND as create mode with no hidden defaults and updates hasSettings on save', async () => {
        client.getAdminShippingOrigin.mockResolvedValueOnce({
            success: true,
            data: { ...sampleOrigins[1], senderProfile: null },
        });
        client.getAdminShippingOriginSettings.mockResolvedValueOnce({
            success: false,
            status: 404,
            code: 'ORIGIN_SETTING_NOT_FOUND',
            errorCode: 'ORIGIN_SETTING_NOT_FOUND',
            error: 'تنظیمات یافت نشد.',
        });
        client.upsertAdminShippingOriginSettings.mockResolvedValueOnce({
            success: true,
            data: {
                originEntityId: 'orig-2',
                originId: 'alpha-two',
                costMode: 'Postex',
                fixedAmountInNoor: null,
                freeShippingThresholdInNoor: 0,
                packagingMode: 'Postex',
                packagingAmountInNoor: 10000,
                collectionType: 'pick_up',
                courierCode: 'IR_POST',
                serviceType: 'EXPRESS',
            },
        });

        renderManager();
        await screen.findByText('مبدأ دو');

        const secondRow = screen.getByText('مبدأ دو').closest('tr');
        expect(within(secondRow).getByText('بدون تنظیمات')).toBeInTheDocument();
        fireEvent.click(within(secondRow).getByRole('button', { name: 'فرستنده و تنظیمات' }));

        const drawer = await screen.findByRole('dialog');
        fireEvent.click(within(drawer).getByRole('tab', { name: /تنظیمات ارسال/ }));

        // در حالت ایجاد جدید، هیچ پیش‌فرضی انتخاب نشده است
        expect(await within(drawer).findByText(/هنوز تنظیمات ارسالی ثبت نشده است/)).toBeInTheDocument();

        fireEvent.click(within(drawer).getByRole('button', { name: 'روش محاسبهٔ هزینهٔ ارسال' }));
        fireEvent.click(screen.getByRole('option', { name: 'پستکس (استعلام آنلاین)' }));

        fireEvent.click(within(drawer).getByRole('button', { name: 'روش بسته‌بندی' }));
        fireEvent.click(screen.getByRole('option', { name: 'پستکس' }));

        // مبلغ بسته‌بندی حتی در حالت Postex الزامی است
        fireEvent.click(within(drawer).getByRole('button', { name: 'روش جمع‌آوری مرسوله' }));
        fireEvent.click(screen.getByRole('option', { name: 'جمع‌آوری توسط پیک' }));
        fireEvent.click(within(drawer).getByRole('button', { name: 'شرکت حمل' }));
        fireEvent.click(screen.getByRole('option', { name: /IR_POST/ }));
        fireEvent.click(within(drawer).getByRole('button', { name: 'نوع سرویس' }));
        fireEvent.click(screen.getByRole('option', { name: /پست پیشتاز \(EXPRESS\)/ }));

        fireEvent.click(within(drawer).getByRole('button', { name: 'ثبت تنظیمات ارسال' }));
        expect(client.upsertAdminShippingOriginSettings).not.toHaveBeenCalled();

        // 0 برای آستانه و 10000 برای بسته‌بندی؛ fixedAmount خالی (null)
        expect(within(drawer).getByText(/خالی = بدون آستانهٔ ارسال رایگان؛ 0 = همهٔ سفارش‌های فیزیکی این مبدأ رایگان ارسال می‌شوند/)).toBeInTheDocument();
        fireEvent.change(within(drawer).getByLabelText(/آستانهٔ ارسال رایگان/), { target: { value: '0' } });
        expect(within(drawer).getByText(/توجه: مقدار 0 یعنی همهٔ سفارش‌های فیزیکی این مبدأ رایگان ارسال می‌شوند/)).toBeInTheDocument();
        fireEvent.change(within(drawer).getByLabelText(/مبلغ بسته‌بندی/), { target: { value: '10000' } });
        fireEvent.click(within(drawer).getByRole('button', { name: 'ثبت تنظیمات ارسال' }));

        await waitFor(() => {
            expect(client.upsertAdminShippingOriginSettings).toHaveBeenCalledWith({
                originId: 'alpha-two',
                payload: {
                    costMode: 'Postex',
                    fixedAmountInNoor: null,
                    freeShippingThresholdInNoor: 0,
                    packagingMode: 'Postex',
                    packagingAmountInNoor: 10000,
                    collectionType: 'pick_up',
                    courierCode: 'IR_POST',
                    serviceType: 'EXPRESS',
                },
            });
            expect(within(drawer).getByText('دارای تنظیمات')).toBeInTheDocument();
        });
    });

    test('keeps unsaved edits in settings tab when saving sender tab and warns before closing dirty drawer', async () => {
        client.updateAdminShippingOriginSenderProfile.mockResolvedValueOnce({
            success: true,
            data: {
                ...sampleOrigins[0],
                senderProfile: {
                    firstName: 'رضا',
                    lastName: 'رضایی',
                    mobileNo: '09123456789',
                    telephoneNo: '01155223344',
                    companyName: null,
                    nationalCode: null,
                    address: 'خیابان امام، پلاک ۱۰',
                    cityId: 12,
                    cityName: 'رامسر',
                    internalCityId: CITY_RAMSAR_ID,
                    provinceId: PROVINCE_MAZANDARAN_ID,
                    provinceName: 'مازندران',
                    cityMatchStatus: 'Matched',
                    postCode: null,
                    lat: 36.9,
                    lon: 50.6,
                },
            },
        });

        renderManager();
        await screen.findByText('مبدأ یک');

        const firstRow = screen.getByText('مبدأ یک').closest('tr');
        fireEvent.click(within(firstRow).getByRole('button', { name: 'فرستنده و تنظیمات' }));
        const drawer = await screen.findByRole('dialog');

        // تغییر ذخیره‌نشده در تب تنظیمات
        fireEvent.click(within(drawer).getByRole('tab', { name: /تنظیمات ارسال/ }));
        const thresholdInput = await within(drawer).findByLabelText(/آستانهٔ ارسال رایگان/);
        fireEvent.change(thresholdInput, { target: { value: '500000' } });

        // بازگشت به تب فرستنده و ذخیرهٔ آن
        fireEvent.click(within(drawer).getByRole('tab', { name: /اطلاعات فرستنده/ }));
        fireEvent.change(within(drawer).getByLabelText(/^نام\s*\*?$/), { target: { value: 'رضا' } });
        fireEvent.click(within(drawer).getByRole('button', { name: 'ذخیرهٔ اطلاعات فرستنده' }));

        await waitFor(() => {
            expect(client.updateAdminShippingOriginSenderProfile).toHaveBeenCalledTimes(1);
        });

        // مقدار ذخیره‌نشدهٔ تب تنظیمات حفظ شده است
        fireEvent.click(within(drawer).getByRole('tab', { name: /تنظیمات ارسال/ }));
        expect(within(drawer).getByLabelText(/آستانهٔ ارسال رایگان/)).toHaveValue('500000');

        // تلاش برای بستن باید تأیید بگیرد
        fireEvent.click(within(drawer).getByRole('button', { name: 'بستن جزئیات مبدأ' }));
        expect(await screen.findByText('بستن با تغییرات ذخیره‌نشده')).toBeInTheDocument();
    });

    test('preserves input on 409 conflict and prevents duplicate submit while request is in flight', async () => {
        let resolveSave;
        client.upsertAdminShippingOriginSettings.mockImplementationOnce(() => new Promise((resolve) => {
            resolveSave = resolve;
        }));

        renderManager();
        await screen.findByText('مبدأ یک');

        const firstRow = screen.getByText('مبدأ یک').closest('tr');
        fireEvent.click(within(firstRow).getByRole('button', { name: 'فرستنده و تنظیمات' }));
        const drawer = await screen.findByRole('dialog');
        fireEvent.click(within(drawer).getByRole('tab', { name: /تنظیمات ارسال/ }));

        const fixedInput = await within(drawer).findByLabelText(/مبلغ ثابت ارسال/);
        fireEvent.change(fixedInput, { target: { value: '220000' } });

        const saveBtn = within(drawer).getByRole('button', { name: 'ذخیرهٔ تنظیمات ارسال' });
        fireEvent.click(saveBtn);
        fireEvent.click(saveBtn);
        expect(client.upsertAdminShippingOriginSettings).toHaveBeenCalledTimes(1);

        resolveSave({
            success: false,
            status: 409,
            code: 'SHIPPING_ORIGIN_CONCURRENT_CHANGE',
            error: 'تغییر هم‌زمان رخ داده است.',
        });

        expect(await within(drawer).findByText('تغییر هم‌زمان رخ داده است.')).toBeInTheDocument();
        expect(within(drawer).getByLabelText(/مبلغ ثابت ارسال/)).toHaveValue('220000');
        expect(within(drawer).getByRole('button', { name: 'بازخوانی اطلاعات' })).toBeInTheDocument();
    });

    test('isolates forms when switching between origins in the same region', async () => {
        client.getAdminShippingOrigin.mockImplementation(({ originId }) => {
            if (originId === 'alpha-one') {
                return Promise.resolve({
                    success: true,
                    data: {
                        ...sampleOrigins[0],
                        senderProfile: {
                            firstName: 'اول',
                            lastName: 'یک',
                            mobileNo: '09121111111',
                            telephoneNo: '01111111111',
                            address: 'آدرس مبدأ اول',
                            cityId: 1,
                            cityName: 'شهر اول',
                        },
                    },
                });
            }
            return Promise.resolve({
                success: true,
                data: { ...sampleOrigins[1], senderProfile: null },
            });
        });

        renderManager();
        await screen.findByText('مبدأ یک');

        // بازکردن مبدأ اول
        fireEvent.click(within(screen.getByText('مبدأ یک').closest('tr')).getByRole('button', { name: 'فرستنده و تنظیمات' }));
        let drawer = await screen.findByRole('dialog');
        await waitFor(() => {
            expect(within(drawer).getByLabelText(/^نام\s*\*?$/)).toHaveValue('اول');
        });

        // بستن و بازکردن مبدأ دوم
        fireEvent.click(within(drawer).getByRole('button', { name: 'بستن جزئیات مبدأ' }));
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

        fireEvent.click(within(screen.getByText('مبدأ دو').closest('tr')).getByRole('button', { name: 'فرستنده و تنظیمات' }));
        drawer = await screen.findByRole('dialog');
        await waitFor(() => {
            expect(within(drawer).getByLabelText(/^نام\s*\*?$/)).toHaveValue('');
        });
    });

    test('editing origin 1 in the same region leaves origin 2 sender profile and settings untouched', async () => {
        const db = {
            'alpha-one': {
                origin: { ...sampleOrigins[0] },
                senderProfile: {
                    firstName: 'سارا',
                    lastName: 'محمدی',
                    mobileNo: '09121111111',
                    telephoneNo: '01111111111',
                    companyName: 'شرکت یک',
                    nationalCode: null,
                    address: 'رامسر، خیابان اول',
                    cityId: 11,
                    cityName: 'رامسر',
                    internalCityId: CITY_RAMSAR_ID,
                    provinceId: PROVINCE_MAZANDARAN_ID,
                    provinceName: 'مازندران',
                    cityMatchStatus: 'Matched',
                    postCode: '1111111111',
                    lat: 36.9,
                    lon: 50.6,
                },
                settings: {
                    originEntityId: 'orig-1',
                    originId: 'alpha-one',
                    costMode: 'Fixed',
                    fixedAmountInNoor: 120000,
                    freeShippingThresholdInNoor: 500000,
                    packagingMode: 'Manual',
                    packagingAmountInNoor: 10000,
                    collectionType: 'courier_drop_off',
                    courierCode: 'IR_POST',
                    serviceType: 'EXPRESS',
                },
            },
            'alpha-two': {
                origin: { ...sampleOrigins[1], hasSettings: true, isSampleSenderProfile: false, isOperational: true },
                senderProfile: {
                    firstName: 'مهدی',
                    lastName: 'کریمی',
                    mobileNo: '09122222222',
                    telephoneNo: '01322222222',
                    companyName: 'شرکت دو',
                    nationalCode: null,
                    address: 'رشت، بلوار گیلان',
                    cityId: 22,
                    cityName: 'رشت',
                    internalCityId: CITY_RASHT_ID,
                    provinceId: PROVINCE_GILAN_ID,
                    provinceName: 'گیلان',
                    cityMatchStatus: 'Matched',
                    postCode: '2222222222',
                    lat: 37.2,
                    lon: 49.5,
                },
                settings: {
                    originEntityId: 'orig-2',
                    originId: 'alpha-two',
                    costMode: 'Postex',
                    fixedAmountInNoor: 90000,
                    freeShippingThresholdInNoor: 0,
                    packagingMode: 'Postex',
                    packagingAmountInNoor: 25000,
                    collectionType: 'pick_up',
                    courierCode: 'CHAPAR',
                    serviceType: 'CHAPAR',
                },
            },
        };

        const originTwoSnapshot = JSON.parse(JSON.stringify(db['alpha-two']));

        client.listAdminShippingOrigins.mockImplementation(() => Promise.resolve({
            success: true,
            data: [db['alpha-one'].origin, db['alpha-two'].origin],
        }));
        client.getAdminShippingOrigin.mockImplementation(({ originId }) => Promise.resolve({
            success: true,
            data: { ...db[originId].origin, senderProfile: db[originId].senderProfile },
        }));
        client.getAdminShippingOriginSettings.mockImplementation(({ originId }) => Promise.resolve({
            success: true,
            data: { ...db[originId].settings },
        }));
        client.updateAdminShippingOriginSenderProfile.mockImplementation(({ originId, senderProfile }) => {
            db[originId].senderProfile = senderProfile;
            return Promise.resolve({
                success: true,
                data: { ...db[originId].origin, senderProfile },
            });
        });
        client.upsertAdminShippingOriginSettings.mockImplementation(({ originId, payload }) => {
            db[originId].settings = { ...db[originId].settings, ...payload };
            return Promise.resolve({
                success: true,
                data: { ...db[originId].settings },
            });
        });

        renderManager();
        await screen.findByText('مبدأ یک');

        // ویرایش اطلاعات فرستنده و تنظیمات مبدأ اول
        fireEvent.click(within(screen.getByText('مبدأ یک').closest('tr')).getByRole('button', { name: 'فرستنده و تنظیمات' }));
        let drawer = await screen.findByRole('dialog');
        await waitFor(() => expect(within(drawer).getByLabelText(/^نام\s*\*?$/)).toHaveValue('سارا'));
        fireEvent.change(within(drawer).getByLabelText(/^نام\s*\*?$/), { target: { value: 'زهرا' } });
        fireEvent.click(within(drawer).getByRole('button', { name: 'ذخیرهٔ اطلاعات فرستنده' }));
        await waitFor(() => expect(client.updateAdminShippingOriginSenderProfile).toHaveBeenCalledTimes(1));

        fireEvent.click(within(drawer).getByRole('tab', { name: /تنظیمات ارسال/ }));
        fireEvent.change(within(drawer).getByLabelText(/مبلغ ثابت ارسال/), { target: { value: '180000' } });
        fireEvent.change(within(drawer).getByLabelText(/مبلغ بسته‌بندی/), { target: { value: '15000' } });
        fireEvent.click(within(drawer).getByRole('button', { name: 'ذخیرهٔ تنظیمات ارسال' }));
        await waitFor(() => expect(client.upsertAdminShippingOriginSettings).toHaveBeenCalledTimes(1));

        // بستن و بررسی مبدأ دوم: همه چیز دست‌نخورده است
        fireEvent.click(within(drawer).getByRole('button', { name: 'بستن جزئیات مبدأ' }));
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

        fireEvent.click(within(screen.getByText('مبدأ دو').closest('tr')).getByRole('button', { name: 'فرستنده و تنظیمات' }));
        drawer = await screen.findByRole('dialog');
        await waitFor(() => expect(within(drawer).getByLabelText(/^نام\s*\*?$/)).toHaveValue('مهدی'));
        expect(within(drawer).getByLabelText(/^نام خانوادگی/)).toHaveValue('کریمی');
        expect(within(drawer).getByLabelText(/نشانی کامل/)).toHaveValue('رشت، بلوار گیلان');
        await waitFor(() => {
            expect(within(drawer).getByRole('button', { name: 'انتخاب استان فرستنده' })).toHaveTextContent('گیلان');
            expect(within(drawer).getByRole('button', { name: 'انتخاب شهر فرستنده' })).toHaveTextContent('رشت');
        });

        fireEvent.click(within(drawer).getByRole('tab', { name: /تنظیمات ارسال/ }));
        expect(within(drawer).getByLabelText(/مبلغ ثابت ارسال/)).toHaveValue('90000');
        expect(within(drawer).getByLabelText(/آستانهٔ ارسال رایگان/)).toHaveValue('0');
        expect(within(drawer).getByLabelText(/مبلغ بسته‌بندی/)).toHaveValue('25000');
        expect(db['alpha-two']).toEqual(originTwoSnapshot);
    });

    test('blocks drawer close and refresh while save is in flight and prevents stale list response from overwriting hasSettings', async () => {
        let resolveStaleList;
        let resolveSaveSettings;
        client.getAdminShippingOrigin.mockResolvedValue({
            success: true,
            data: { ...sampleOrigins[1], senderProfile: null },
        });
        client.getAdminShippingOriginSettings.mockResolvedValue({
            success: false,
            status: 404,
            code: 'ORIGIN_SETTING_NOT_FOUND',
            errorCode: 'ORIGIN_SETTING_NOT_FOUND',
            error: 'تنظیمات یافت نشد.',
        });
        client.upsertAdminShippingOriginSettings.mockImplementationOnce(() => new Promise((resolve) => {
            resolveSaveSettings = resolve;
        }));

        renderManager();
        await screen.findByText('مبدأ دو');

        // ابتدا مبدأ دو باز می‌شود
        const secondRow = screen.getByText('مبدأ دو').closest('tr');
        fireEvent.click(within(secondRow).getByRole('button', { name: 'فرستنده و تنظیمات' }));
        const drawer = await screen.findByRole('dialog');

        // ذخیرهٔ یک تغییر روی تب فرستنده، بازخوانی پس‌زمینه (silent) با پاسخ دارای تأخیر شروع می‌کند
        client.updateAdminShippingOriginSenderProfile.mockResolvedValueOnce({
            success: true,
            data: { ...sampleOrigins[1], senderProfile: null },
        });
        client.listAdminShippingOrigins.mockImplementationOnce(() => new Promise((resolve) => {
            resolveStaleList = resolve;
        }));
        // یک ذخیرهٔ سریع روی تب فرستنده، بازخوانی پس‌زمینه (silent) دارای تأخیر را شروع می‌کند
        await within(drawer).findByText(/هنوز اطلاعات فرستنده ثبت نشده است/);
        fireEvent.change(within(drawer).getByLabelText(/^نام\s*\*?$/), { target: { value: 'علی' } });
        fireEvent.change(within(drawer).getByLabelText(/^نام خانوادگی/), { target: { value: 'رضایی' } });
        fireEvent.change(within(drawer).getByLabelText(/شماره موبایل/), { target: { value: '09123456789' } });
        fireEvent.change(within(drawer).getByLabelText(/تلفن ثابت/), { target: { value: '01155223344' } });
        await waitFor(() => expect(within(drawer).getByRole('button', { name: 'انتخاب استان فرستنده' })).not.toBeDisabled());
        fireEvent.click(within(drawer).getByRole('button', { name: 'انتخاب استان فرستنده' }));
        fireEvent.click(screen.getByRole('option', { name: 'مازندران' }));
        await waitFor(() => expect(within(drawer).getByRole('button', { name: 'انتخاب شهر فرستنده' })).not.toBeDisabled());
        fireEvent.click(within(drawer).getByRole('button', { name: 'انتخاب شهر فرستنده' }));
        fireEvent.click(screen.getByRole('option', { name: 'رامسر (کد پستکس: 12)' }));
        fireEvent.change(within(drawer).getByLabelText(/نشانی کامل/), { target: { value: 'خیابان امام، پلاک ۱۰' } });
        fireEvent.click(within(drawer).getByRole('button', { name: 'ذخیرهٔ اطلاعات فرستنده' }));
        await waitFor(() => expect(client.updateAdminShippingOriginSenderProfile).toHaveBeenCalledTimes(1));

        // حالا با بازخوانی قبلیِ در حال انتظار (hasSettings: false)، تب تنظیمات ذخیره می‌شود
        fireEvent.click(within(drawer).getByRole('tab', { name: /تنظیمات ارسال/ }));
        await within(drawer).findByText(/هنوز تنظیمات ارسالی ثبت نشده است/);
        fireEvent.click(within(drawer).getByRole('button', { name: 'روش محاسبهٔ هزینهٔ ارسال' }));
        fireEvent.click(screen.getByRole('option', { name: 'پستکس (استعلام آنلاین)' }));
        fireEvent.click(within(drawer).getByRole('button', { name: 'روش بسته‌بندی' }));
        fireEvent.click(screen.getByRole('option', { name: 'پستکس' }));
        fireEvent.click(within(drawer).getByRole('button', { name: 'روش جمع‌آوری مرسوله' }));
        fireEvent.click(screen.getByRole('option', { name: 'جمع‌آوری توسط پیک' }));
        fireEvent.click(within(drawer).getByRole('button', { name: 'شرکت حمل' }));
        fireEvent.click(screen.getByRole('option', { name: /IR_POST/ }));
        fireEvent.click(within(drawer).getByRole('button', { name: 'نوع سرویس' }));
        fireEvent.click(screen.getByRole('option', { name: /پست پیشتاز \(EXPRESS\)/ }));
        fireEvent.change(within(drawer).getByLabelText(/مبلغ بسته‌بندی/), { target: { value: '12000' } });

        const originGetsBeforeSave = client.getAdminShippingOrigin.mock.calls.length;
        fireEvent.click(within(drawer).getByRole('button', { name: 'ثبت تنظیمات ارسال' }));

        // هنگام ذخیره: بستن، بازخوانی و ارسال دوباره مسدود هستند
        fireEvent.click(within(drawer).getByRole('button', { name: 'بستن جزئیات مبدأ' }));
        fireEvent.click(within(drawer).getByRole('button', { name: 'تازه‌سازی' }));
        fireEvent.click(within(drawer).getByRole('button', { name: 'ثبت تنظیمات ارسال' }));
        expect(screen.getByRole('dialog')).toBeInTheDocument();
        expect(client.getAdminShippingOrigin).toHaveBeenCalledTimes(originGetsBeforeSave);
        expect(client.upsertAdminShippingOriginSettings).toHaveBeenCalledTimes(1);

        // پایان ذخیره با موفقیت (بازخوانی جدید hasSettings: true برمی‌گرداند)
        client.listAdminShippingOrigins.mockResolvedValueOnce({
            success: true,
            data: [sampleOrigins[0], { ...sampleOrigins[1], hasSettings: true }],
        });
        await act(async () => {
            resolveSaveSettings({
                success: true,
                data: {
                    originEntityId: 'orig-2',
                    originId: 'alpha-two',
                    costMode: 'Postex',
                    fixedAmountInNoor: null,
                    freeShippingThresholdInNoor: null,
                    packagingMode: 'Postex',
                    packagingAmountInNoor: 12000,
                    collectionType: 'pick_up',
                    courierCode: 'IR_POST',
                    serviceType: 'EXPRESS',
                },
            });
        });

        const table = screen.getByRole('table');
        await waitFor(() => {
            expect(within(drawer).getByText('دارای تنظیمات')).toBeInTheDocument();
            expect(within(within(table).getByText('مبدأ دو').closest('tr')).getByText('دارای تنظیمات')).toBeInTheDocument();
        });

        // پاسخ قدیمی لیست که بعداً می‌رسد نباید وضعیت جدید hasSettings را بازنویسی کند
        await act(async () => {
            resolveStaleList({ success: true, data: sampleOrigins });
        });
        await waitFor(() => {
            expect(within(drawer).getByText('دارای تنظیمات')).toBeInTheDocument();
            expect(within(within(table).getByText('مبدأ دو').closest('tr')).getByText('دارای تنظیمات')).toBeInTheDocument();
        });
    });

    test('shows fallback guidance hints in Postex mode, preserves amounts across mode switches, and distinguishes 0 from empty on save and reload', async () => {
        client.getAdminShippingOriginSettings.mockResolvedValue({
            success: true,
            data: {
                originEntityId: 'orig-1',
                originId: 'alpha-one',
                costMode: 'Fixed',
                fixedAmountInNoor: 150000,
                freeShippingThresholdInNoor: null,
                packagingMode: 'Manual',
                packagingAmountInNoor: 15000,
                collectionType: 'courier_drop_off',
                courierCode: 'IR_POST',
                serviceType: 'EXPRESS',
            },
        });
        client.upsertAdminShippingOriginSettings.mockResolvedValueOnce({
            success: true,
            data: {
                originEntityId: 'orig-1',
                originId: 'alpha-one',
                costMode: 'Postex',
                fixedAmountInNoor: 0,
                freeShippingThresholdInNoor: null,
                packagingMode: 'Postex',
                packagingAmountInNoor: 15000,
                collectionType: 'courier_drop_off',
                courierCode: 'IR_POST',
                serviceType: 'EXPRESS',
            },
        });

        renderManager();
        await screen.findByText('مبدأ یک');

        const firstRow = screen.getByText('مبدأ یک').closest('tr');
        fireEvent.click(within(firstRow).getByRole('button', { name: 'فرستنده و تنظیمات' }));
        const drawer = await screen.findByRole('dialog');
        fireEvent.click(within(drawer).getByRole('tab', { name: /تنظیمات ارسال/ }));

        const fixedInput = await within(drawer).findByLabelText(/مبلغ ثابت ارسال/);
        const packagingInput = within(drawer).getByLabelText(/مبلغ بسته‌بندی/);
        expect(fixedInput).toHaveValue('150000');
        expect(packagingInput).toHaveValue('15000');

        // تغییر روش هزینه به Postex: مقدار مبلغ ثابت حفظ می‌شود و راهنمای جایگزین نمایش داده می‌شود
        fireEvent.click(within(drawer).getByRole('button', { name: 'روش محاسبهٔ هزینهٔ ارسال' }));
        fireEvent.click(screen.getByRole('option', { name: 'پستکس (استعلام آنلاین)' }));
        expect(fixedInput).toHaveValue('150000');
        expect(within(drawer).getByText(/هنگام اختلال استعلام پستکس، مقدار مثبت به‌عنوان نرخ جایگزین این مبدأ استفاده می‌شود/)).toBeInTheDocument();
        expect(within(drawer).getByText(/مقدار خالی یا صفر نرخ جایگزین ندارد/)).toBeInTheDocument();

        // تغییر روش بسته‌بندی به Postex: مقدار مبلغ دستی حفظ می‌شود و راهنمای جایگزین نمایش داده می‌شود
        fireEvent.click(within(drawer).getByRole('button', { name: 'روش بسته‌بندی' }));
        fireEvent.click(screen.getByRole('option', { name: 'پستکس' }));
        expect(packagingInput).toHaveValue('15000');
        expect(within(drawer).getByText(/این مبلغ دستی جایگزین هزینهٔ بسته‌بندی می‌شود و روش واقعی بسته‌بندی تغییر نمی‌کند/)).toBeInTheDocument();

        // مقدار صفر با خالی متمایز است و با تغییر مجدد روش حفظ می‌شود
        fireEvent.change(fixedInput, { target: { value: '0' } });
        fireEvent.click(within(drawer).getByRole('button', { name: 'روش محاسبهٔ هزینهٔ ارسال' }));
        fireEvent.click(screen.getByRole('option', { name: 'نرخ ثابت' }));
        expect(fixedInput).toHaveValue('0');

        fireEvent.click(within(drawer).getByRole('button', { name: 'روش محاسبهٔ هزینهٔ ارسال' }));
        fireEvent.click(screen.getByRole('option', { name: 'پستکس (استعلام آنلاین)' }));
        expect(fixedInput).toHaveValue('0');

        fireEvent.click(within(drawer).getByRole('button', { name: 'ذخیرهٔ تنظیمات ارسال' }));
        await waitFor(() => {
            expect(client.upsertAdminShippingOriginSettings).toHaveBeenCalledWith({
                originId: 'alpha-one',
                payload: {
                    costMode: 'Postex',
                    fixedAmountInNoor: 0,
                    freeShippingThresholdInNoor: null,
                    packagingMode: 'Postex',
                    packagingAmountInNoor: 15000,
                    collectionType: 'courier_drop_off',
                    courierCode: 'IR_POST',
                    serviceType: 'EXPRESS',
                },
            });
        });

        // بازخوانی تنظیمات با fixedAmountInNoor: 0 و freeShippingThresholdInNoor: null
        client.getAdminShippingOriginSettings.mockResolvedValueOnce({
            success: true,
            data: {
                originEntityId: 'orig-1',
                originId: 'alpha-one',
                costMode: 'Postex',
                fixedAmountInNoor: 0,
                freeShippingThresholdInNoor: null,
                packagingMode: 'Postex',
                packagingAmountInNoor: 15000,
                collectionType: 'courier_drop_off',
                courierCode: 'IR_POST',
                serviceType: 'EXPRESS',
            },
        });
        fireEvent.click(within(drawer).getByRole('button', { name: 'تازه‌سازی' }));

        await waitFor(() => {
            expect(within(drawer).getByLabelText(/مبلغ ثابت ارسال/)).toHaveValue('0');
            expect(within(drawer).getByLabelText(/آستانهٔ ارسال رایگان/)).toHaveValue('');
            expect(within(drawer).getByLabelText(/مبلغ بسته‌بندی/)).toHaveValue('15000');
        });
    });

    test('changing province clears selected city in SenderProfileForm', async () => {
        renderManager();
        await screen.findByText('مبدأ یک');

        fireEvent.click(within(screen.getByText('مبدأ یک').closest('tr')).getByRole('button', { name: 'فرستنده و تنظیمات' }));
        const drawer = await screen.findByRole('dialog');

        await waitFor(() => {
            expect(within(drawer).getByRole('button', { name: 'انتخاب استان فرستنده' })).toHaveTextContent('مازندران');
            expect(within(drawer).getByRole('button', { name: 'انتخاب شهر فرستنده' })).toHaveTextContent('رامسر');
        });

        fireEvent.click(within(drawer).getByRole('button', { name: 'انتخاب استان فرستنده' }));
        fireEvent.click(screen.getByRole('option', { name: 'گیلان' }));

        await waitFor(() => {
            expect(within(drawer).getByRole('button', { name: 'انتخاب استان فرستنده' })).toHaveTextContent('گیلان');
            expect(within(drawer).getByRole('button', { name: 'انتخاب شهر فرستنده' })).toHaveTextContent('انتخاب شهر...');
        });
    });

    test('unmatched legacy city shows warning without auto-selecting or overwriting', async () => {
        client.getAdminShippingOrigin.mockResolvedValueOnce({
            success: true,
            data: {
                ...sampleOrigins[0],
                senderProfile: {
                    firstName: 'علی',
                    lastName: 'رضایی',
                    mobileNo: '09123456789',
                    telephoneNo: '01155223344',
                    companyName: null,
                    nationalCode: null,
                    address: 'خیابان امام، پلاک ۱۰',
                    cityId: 999,
                    cityName: 'شهر قدیمی',
                    internalCityId: null,
                    provinceId: null,
                    provinceName: null,
                    cityMatchStatus: 'Unmapped',
                    postCode: null,
                    lat: null,
                    lon: null,
                },
            },
        });

        renderManager();
        await screen.findByText('مبدأ یک');

        fireEvent.click(within(screen.getByText('مبدأ یک').closest('tr')).getByRole('button', { name: 'فرستنده و تنظیمات' }));
        const drawer = await screen.findByRole('dialog');

        await waitFor(() => {
            expect(within(drawer).getByText(/شهر ذخیره‌شدهٔ قبلی \(شهر قدیمی \/ کد 999\)/)).toBeInTheDocument();
        });
        expect(within(drawer).getByRole('button', { name: 'انتخاب استان فرستنده' })).toHaveTextContent('انتخاب استان...');
        expect(within(drawer).getByRole('button', { name: 'انتخاب شهر فرستنده' })).toBeDisabled();
    });

    test('geography API error preserves form values and allows deleting sender profile independently', async () => {
        client.listAdminGeographyProvinces.mockResolvedValueOnce({
            success: false,
            status: 503,
            error: 'سرویس جغرافیایی موقتاً در دسترس نیست.',
        });
        client.updateAdminShippingOriginSenderProfile.mockResolvedValueOnce({
            success: true,
            data: { ...sampleOrigins[0], hasSenderProfile: false, senderProfile: null },
        });

        renderManager();
        await screen.findByText('مبدأ یک');

        fireEvent.click(within(screen.getByText('مبدأ یک').closest('tr')).getByRole('button', { name: 'فرستنده و تنظیمات' }));
        const drawer = await screen.findByRole('dialog');

        await waitFor(() => {
            expect(within(drawer).getByText(/سرویس جغرافیایی موقتاً در دسترس نیست/)).toBeInTheDocument();
            expect(within(drawer).getByLabelText(/^نام\s*\*?$/)).toHaveValue('علی');
        });
        expect(within(drawer).getByRole('button', { name: 'حذف اطلاعات فرستنده' })).not.toBeDisabled();

        fireEvent.click(within(drawer).getByRole('button', { name: 'حذف اطلاعات فرستنده' }));
        const confirmBtn = await screen.findByRole('button', { name: 'حذف اطلاعات' });
        fireEvent.click(confirmBtn);

        await waitFor(() => {
            expect(client.updateAdminShippingOriginSenderProfile).toHaveBeenCalledWith({
                originId: 'alpha-one',
                senderProfile: null,
            });
        });
    });
});
