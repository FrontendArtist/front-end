/**
 * تست واحد برای کلاینت سروری مدیریت مناطق و مبدأهای ارسال (I18 / SHIP-ADMIN-A).
 */
import {
    createShippingOriginWithByeMoney,
    getShippingOriginSettingsWithByeMoney,
    getShippingOriginWithByeMoney,
    listGeographyProvinceCitiesWithByeMoney,
    listShippingOriginsWithByeMoney,
    listShippingRegionsWithByeMoney,
    pickAdminShippingOrigin,
    pickAdminShippingOriginDetail,
    pickAdminShippingRegion,
    setShippingOriginStatusWithByeMoney,
    updateShippingOriginSenderProfileWithByeMoney,
    updateShippingOriginWithByeMoney,
    updateShippingRegionWithByeMoney,
    upsertShippingOriginSettingsWithByeMoney,
} from '@/lib/byeMoneyShipping';
import { parseOptionalSafeWholeAmount, parseRawSettingsJson } from '@/lib/shippingOriginSettings';

const JWT = 'server-jwt-token';

function mockFetch(status, body) {
    global.fetch = jest.fn().mockResolvedValue({
        ok: status >= 200 && status < 300,
        status,
        json: async () => body,
    });
}

describe('byeMoneyShipping', () => {
    afterEach(() => {
        jest.restoreAllMocks();
        delete global.fetch;
    });

    test('preserves failed catalog synchronization in origin mutations', () => {
        expect(pickAdminShippingOrigin({ originId: 'ramsar', catalogSyncSucceeded: false }))
            .toHaveProperty('catalogSyncSucceeded', false);
        expect(pickAdminShippingOriginDetail({ originId: 'ramsar', catalogSyncSucceeded: true }))
            .toHaveProperty('catalogSyncSucceeded', true);
    });

    test('pickAdminShippingOrigin strips senderProfile and keeps server readiness flags', () => {
        const picked = pickAdminShippingOrigin({
            id: 'orig-guid-1',
            originId: 'ramsar',
            sellerId: 'TARHE_ELAHI',
            displayName: 'رامسر',
            regionId: 'reg-guid-1',
            regionCode: 'north',
            regionDisplayName: 'شمال',
            regionIsActive: true,
            isActive: false,
            hasSenderProfile: true,
            isSampleSenderProfile: true,
            hasPickupCoordinates: false,
            hasSettings: true,
            isOperational: false,
            senderProfile: {
                firstName: 'علی',
                lastName: 'رضایی',
                mobileNo: '09123456789',
                address: 'آدرس حساس',
            },
        });

        expect(picked).not.toHaveProperty('senderProfile');
        expect(picked.hasSenderProfile).toBe(true);
        expect(picked.isSampleSenderProfile).toBe(true);
        expect(picked.hasPickupCoordinates).toBe(false);
        expect(picked.hasSettings).toBe(true);
        expect(picked.isOperational).toBe(false);
    });

    test('pickAdminShippingRegion keeps only expected region fields', () => {
        const picked = pickAdminShippingRegion({
            id: 'reg-1',
            code: 'north',
            displayName: 'شمال',
            isActive: true,
            originCount: 3,
            activeOriginCount: 2,
            extraSecret: 'hidden',
        });

        expect(picked).not.toHaveProperty('extraSecret');
        expect(picked).toMatchObject({
            id: 'reg-1',
            code: 'north',
            displayName: 'شمال',
            isActive: true,
            originCount: 3,
            activeOriginCount: 2,
        });
    });

    test('returns 401 without calling fetch when jwt is missing', async () => {
        global.fetch = jest.fn();
        const res = await listShippingRegionsWithByeMoney({ jwt: '' });
        expect(res.success).toBe(false);
        expect(res.status).toBe(401);
        expect(global.fetch).not.toHaveBeenCalled();
    });

    test('createShippingOriginWithByeMoney always forces isActive: false and drops extra fields', async () => {
        mockFetch(201, {
            id: 'orig-2',
            originId: 'rasht',
            displayName: 'رشت',
            regionId: 'reg-1',
            isActive: false,
            senderProfile: { mobileNo: '09120000000' },
        });

        const res = await createShippingOriginWithByeMoney({
            jwt: JWT,
            payload: {
                originId: ' rasht ',
                displayName: ' رشت ',
                regionId: ' reg-1 ',
                isActive: true,
                senderProfile: { mobileNo: '09120000000' },
            },
        });

        expect(res.success).toBe(true);
        expect(res.data).not.toHaveProperty('senderProfile');
        const [url, init] = global.fetch.mock.calls[0];
        expect(url).toMatch(/\/api\/admin\/shipping-origins$/);
        expect(init.method).toBe('POST');
        expect(JSON.parse(init.body)).toEqual({
            originId: 'rasht',
            displayName: 'رشت',
            regionId: 'reg-1',
            isActive: false,
        });
    });

    test('listShippingOriginsWithByeMoney forwards regionId and isActive query filters', async () => {
        mockFetch(200, []);
        await listShippingOriginsWithByeMoney({ jwt: JWT, regionId: 'reg-1', isActive: false });
        const [url] = global.fetch.mock.calls[0];
        expect(url).toContain('regionId=reg-1');
        expect(url).toContain('isActive=false');
    });

    test('updateShippingRegionWithByeMoney sends only allowed fields and uses regionId UUID', async () => {
        mockFetch(200, { id: 'reg-uuid', code: 'north', displayName: 'شمال جدید', isActive: true });
        await updateShippingRegionWithByeMoney({
            jwt: JWT,
            regionId: 'reg-uuid',
            payload: { displayName: ' شمال جدید ', isActive: true, code: 'hacked' },
        });

        const [url, init] = global.fetch.mock.calls[0];
        expect(url).toMatch(/\/api\/admin\/shipping-regions\/reg-uuid$/);
        expect(init.method).toBe('PUT');
        expect(JSON.parse(init.body)).toEqual({ displayName: 'شمال جدید', isActive: true });
    });

    test('updateShippingOriginWithByeMoney uses originId slug and drops extra fields', async () => {
        mockFetch(200, { id: 'orig-1', originId: 'ramsar', displayName: 'رامسر ۲', regionId: 'reg-2' });
        await updateShippingOriginWithByeMoney({
            jwt: JWT,
            originId: 'ramsar',
            payload: { displayName: ' رامسر ۲ ', regionId: ' reg-2 ', isActive: true },
        });

        const [url, init] = global.fetch.mock.calls[0];
        expect(url).toMatch(/\/api\/admin\/shipping-origins\/ramsar$/);
        expect(init.method).toBe('PUT');
        expect(JSON.parse(init.body)).toEqual({ displayName: 'رامسر ۲', regionId: 'reg-2' });
    });

    test('setShippingOriginStatusWithByeMoney passes through 409 errorCode and Persian message', async () => {
        mockFetch(409, {
            errorCode: 'ORIGIN_SENDER_SAMPLE_PROFILE',
            message: 'پروفایل فرستنده نمونه است و امکان فعال‌سازی وجود ندارد.',
        });

        const res = await setShippingOriginStatusWithByeMoney({
            jwt: JWT,
            originId: 'ramsar',
            isActive: true,
        });

        expect(res).toEqual({
            success: false,
            status: 409,
            code: 'ORIGIN_SENDER_SAMPLE_PROFILE',
            errorCode: 'ORIGIN_SENDER_SAMPLE_PROFILE',
            error: 'پروفایل فرستنده نمونه است و امکان فعال‌سازی وجود ندارد.',
        });
    });

    test('handles FluentValidation 400 errors array cleanly', async () => {
        mockFetch(400, {
            errors: {
                OriginId: ['فرمت شناسهٔ مبدأ نامعتبر است.'],
            },
        });

        const res = await createShippingOriginWithByeMoney({
            jwt: JWT,
            payload: { originId: 'BAD', displayName: 'تست', regionId: 'reg-1' },
        });

        expect(res.success).toBe(false);
        expect(res.status).toBe(400);
        expect(res.error).toContain('فرمت شناسهٔ مبدأ نامعتبر است.');
    });

    test('handles network failure without throwing', async () => {
        const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
        global.fetch = jest.fn().mockRejectedValue(new Error('ECONNREFUSED'));

        const res = await listShippingOriginsWithByeMoney({ jwt: JWT });
        expect(res.success).toBe(false);
        expect(res.error).toBe('خطا در برقراری ارتباط با سامانه مالی.');
        consoleSpy.mockRestore();
    });

    test('pickAdminShippingOriginDetail preserves 0 vs null coordinates', () => {
        const picked = pickAdminShippingOriginDetail({
            id: 'orig-1',
            originId: 'ramsar',
            displayName: 'رامسر',
            regionId: 'reg-1',
            regionCode: 'north',
            regionDisplayName: 'شمال',
            regionIsActive: true,
            isActive: false,
            hasSenderProfile: true,
            senderProfile: {
                firstName: 'علی',
                lastName: 'رضایی',
                mobileNo: '09123456789',
                telephoneNo: '01155223344',
                address: 'خیابان امام',
                cityId: 12,
                cityName: 'رامسر',
                lat: 0,
                lon: 0,
                companyName: null,
                postCode: null,
            },
        });

        expect(picked.senderProfile.lat).toBe(0);
        expect(picked.senderProfile.lon).toBe(0);
        expect(picked.senderProfile.companyName).toBeNull();
        expect(picked.senderProfile.postCode).toBeNull();
    });

    test('getShippingOriginWithByeMoney calls single-origin endpoint and keeps senderProfile', async () => {
        mockFetch(200, {
            id: 'orig-1',
            originId: 'ramsar',
            displayName: 'رامسر',
            regionId: 'reg-1',
            regionCode: 'north',
            regionDisplayName: 'شمال',
            regionIsActive: true,
            isActive: false,
            hasSenderProfile: true,
            senderProfile: {
                firstName: 'علی',
                lastName: 'رضایی',
                mobileNo: '09123456789',
                telephoneNo: '01155223344',
                address: 'خیابان امام',
                cityId: 12,
                cityName: 'رامسر',
                lat: 36.9,
                lon: 50.6,
            },
        });

        const res = await getShippingOriginWithByeMoney({ jwt: JWT, originId: 'ramsar' });
        expect(res.success).toBe(true);
        expect(res.data.senderProfile.cityId).toBe(12);
        expect(global.fetch.mock.calls[0][0]).toMatch(/\/api\/admin\/shipping-origins\/ramsar$/);
    });

    test('updateShippingOriginSenderProfileWithByeMoney allows null and rejects unpaired coordinates', async () => {
        global.fetch = jest.fn();
        const invalid = await updateShippingOriginSenderProfileWithByeMoney({
            jwt: JWT,
            originId: 'ramsar',
            senderProfile: {
                firstName: 'علی',
                lastName: 'رضایی',
                mobileNo: '09123456789',
                telephoneNo: '01155223344',
                address: 'خیابان امام',
                cityId: 12,
                cityName: 'رامسر',
                lat: 36.9,
                lon: null,
            },
        });
        expect(invalid.success).toBe(false);
        expect(invalid.status).toBe(400);
        expect(global.fetch).not.toHaveBeenCalled();

        mockFetch(200, {
            id: 'orig-1',
            originId: 'ramsar',
            displayName: 'رامسر',
            regionId: 'reg-1',
            regionCode: 'north',
            regionDisplayName: 'شمال',
            regionIsActive: true,
            isActive: false,
            hasSenderProfile: false,
            senderProfile: null,
        });
        const cleared = await updateShippingOriginSenderProfileWithByeMoney({
            jwt: JWT,
            originId: 'ramsar',
            senderProfile: null,
        });
        expect(cleared.success).toBe(true);
        expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toEqual({ senderProfile: null });
    });

    test('getShippingOriginSettingsWithByeMoney detects unsafe JS integers from raw JSON without rounding', async () => {
        const rawJson = JSON.stringify({
            originEntityId: 'orig-1',
            originId: 'ramsar',
            costMode: 'Fixed',
            fixedAmountInNoor: 100,
            freeShippingThresholdInNoor: 0,
            packagingMode: 'Manual',
            packagingAmountInNoor: 5000,
            collectionType: 'courier_drop_off',
            courierCode: 'IR_POST',
            serviceType: 'EXPRESS',
        }).replace('"fixedAmountInNoor":100', '"fixedAmountInNoor":999999999999999999');

        global.fetch = jest.fn().mockResolvedValue({
            ok: true,
            status: 200,
            text: async () => rawJson,
            json: async () => JSON.parse(rawJson),
        });

        const res = await getShippingOriginSettingsWithByeMoney({ jwt: JWT, originId: 'ramsar' });
        expect(res.success).toBe(true);
        expect(res.data.unsafeAmountFields).toContain('fixedAmountInNoor');
        expect(res.data.rawAmountValues.fixedAmountInNoor).toBe('999999999999999999');
        expect(res.data.freeShippingThresholdInNoor).toBe(0);
    });

    test('upsertShippingOriginSettingsWithByeMoney preserves null vs 0 and validates packaging/courier rules', async () => {
        global.fetch = jest.fn();

        const missingPackaging = await upsertShippingOriginSettingsWithByeMoney({
            jwt: JWT,
            originId: 'ramsar',
            payload: {
                costMode: 'Postex',
                fixedAmountInNoor: null,
                freeShippingThresholdInNoor: 0,
                packagingMode: 'Postex',
                packagingAmountInNoor: null,
                collectionType: 'pick_up',
                courierCode: 'IR_POST',
                serviceType: 'EXPRESS',
            },
        });
        expect(missingPackaging.success).toBe(false);
        expect(missingPackaging.status).toBe(400);
        expect(global.fetch).not.toHaveBeenCalled();

        const incompatible = await upsertShippingOriginSettingsWithByeMoney({
            jwt: JWT,
            originId: 'ramsar',
            payload: {
                costMode: 'Postex',
                fixedAmountInNoor: null,
                freeShippingThresholdInNoor: 0,
                packagingMode: 'Manual',
                packagingAmountInNoor: 0,
                collectionType: 'courier_drop_off',
                courierCode: 'IR_POST',
                serviceType: 'CHAPAR',
            },
        });
        expect(incompatible.success).toBe(false);
        expect(incompatible.status).toBe(400);
        expect(global.fetch).not.toHaveBeenCalled();

        mockFetch(200, {
            originEntityId: 'orig-1',
            originId: 'ramsar',
            costMode: 'Postex',
            fixedAmountInNoor: null,
            freeShippingThresholdInNoor: 0,
            packagingMode: 'Manual',
            packagingAmountInNoor: 0,
            collectionType: 'courier_drop_off',
            courierCode: 'IR_POST',
            serviceType: 'EXPRESS',
        });
        const ok = await upsertShippingOriginSettingsWithByeMoney({
            jwt: JWT,
            originId: 'ramsar',
            payload: {
                costMode: 'Postex',
                fixedAmountInNoor: null,
                freeShippingThresholdInNoor: 0,
                packagingMode: 'Manual',
                packagingAmountInNoor: 0,
                collectionType: 'courier_drop_off',
                courierCode: 'IR_POST',
                serviceType: 'EXPRESS',
            },
        });
        expect(ok.success).toBe(true);
        const sent = JSON.parse(global.fetch.mock.calls[0][1].body);
        expect(sent.fixedAmountInNoor).toBeNull();
        expect(sent.freeShippingThresholdInNoor).toBe(0);
        expect(sent.packagingAmountInNoor).toBe(0);
    });

    test('parseOptionalSafeWholeAmount rejects unsafe integers and distinguishes empty from 0', () => {
        expect(parseOptionalSafeWholeAmount('', { required: false })).toEqual({ ok: true, value: null });
        expect(parseOptionalSafeWholeAmount('0', { required: false })).toEqual({ ok: true, value: 0 });
        expect(parseOptionalSafeWholeAmount('9007199254740992', { required: false }).unsafe).toBe(true);
        const raw = parseRawSettingsJson('{"packagingAmountInNoor":999999999999999999}');
        expect(raw.unsafeAmountFields).toEqual(['packagingAmountInNoor']);
        expect(raw.rawAmountValues.packagingAmountInNoor).toBe('999999999999999999');
    });

    test('sender profile rejects manual cityId/cityName and requires valid UUID provinceId and internalCityId', async () => {
        const PROVINCE_ID = '11111111-1111-1111-1111-111111111111';
        const CITY_ID = '22222222-2222-2222-2222-222222222222';
        global.fetch = jest.fn();

        const manualFields = await updateShippingOriginSenderProfileWithByeMoney({
            jwt: JWT,
            originId: 'ramsar',
            senderProfile: {
                firstName: 'علی',
                lastName: 'رضایی',
                mobileNo: '09123456789',
                telephoneNo: '01155223344',
                address: 'خیابان امام',
                cityId: 12,
                cityName: 'رامسر',
            },
        });
        expect(manualFields.success).toBe(false);
        expect(manualFields.status).toBe(400);
        expect(manualFields.fieldErrors.internalCityId).toBeTruthy();
        expect(global.fetch).not.toHaveBeenCalled();

        const badUuid = await updateShippingOriginSenderProfileWithByeMoney({
            jwt: JWT,
            originId: 'ramsar',
            senderProfile: {
                firstName: 'علی',
                lastName: 'رضایی',
                mobileNo: '09123456789',
                telephoneNo: '01155223344',
                address: 'خیابان امام',
                provinceId: 'not-a-uuid',
                internalCityId: CITY_ID,
            },
        });
        expect(badUuid.success).toBe(false);
        expect(badUuid.status).toBe(400);
        expect(badUuid.fieldErrors.provinceId).toBeTruthy();
        expect(global.fetch).not.toHaveBeenCalled();

        mockFetch(200, {
            id: 'orig-1',
            originId: 'ramsar',
            senderProfile: {
                cityId: 12,
                cityName: 'رامسر',
                internalCityId: CITY_ID,
                provinceId: PROVINCE_ID,
                provinceName: 'مازندران',
                cityMatchStatus: 'Matched',
            },
        });
        const valid = await updateShippingOriginSenderProfileWithByeMoney({
            jwt: JWT,
            originId: 'ramsar',
            senderProfile: {
                firstName: 'علی',
                lastName: 'رضایی',
                mobileNo: '09123456789',
                telephoneNo: '01155223344',
                address: 'خیابان امام',
                provinceId: PROVINCE_ID,
                internalCityId: CITY_ID,
            },
        });
        expect(valid.success).toBe(true);
        expect(valid.data.senderProfile.cityMatchStatus).toBe('Matched');
        expect(valid.data.senderProfile.provinceId).toBe(PROVINCE_ID);
        expect(valid.data.senderProfile.internalCityId).toBe(CITY_ID);
    });

    test('enum case sensitivity matches I18 (costMode/packagingMode insensitive, collectionType lowercase only)', async () => {
        global.fetch = jest.fn();
        const badCollectionCase = await upsertShippingOriginSettingsWithByeMoney({
            jwt: JWT,
            originId: 'ramsar',
            payload: {
                costMode: 'fixed',
                fixedAmountInNoor: 100000,
                freeShippingThresholdInNoor: null,
                packagingMode: 'manual',
                packagingAmountInNoor: 0,
                collectionType: 'PICK_UP',
                courierCode: 'IR_POST',
                serviceType: 'EXPRESS',
            },
        });
        expect(badCollectionCase.success).toBe(false);
        expect(badCollectionCase.status).toBe(400);
        expect(badCollectionCase.fieldErrors.collectionType).toBeTruthy();
        expect(global.fetch).not.toHaveBeenCalled();

        mockFetch(200, {
            originEntityId: 'orig-1',
            originId: 'ramsar',
            costMode: 'Fixed',
            fixedAmountInNoor: 100000,
            freeShippingThresholdInNoor: null,
            packagingMode: 'Manual',
            packagingAmountInNoor: 0,
            collectionType: 'pick_up',
            courierCode: 'IR_POST',
            serviceType: 'EXPRESS',
        });
        const okCase = await upsertShippingOriginSettingsWithByeMoney({
            jwt: JWT,
            originId: 'ramsar',
            payload: {
                costMode: 'fixed',
                fixedAmountInNoor: 100000,
                freeShippingThresholdInNoor: null,
                packagingMode: 'MANUAL',
                packagingAmountInNoor: 0,
                collectionType: 'pick_up',
                courierCode: 'IR_POST',
                serviceType: 'EXPRESS',
            },
        });
        expect(okCase.success).toBe(true);
        const sent = JSON.parse(global.fetch.mock.calls[0][1].body);
        expect(sent.costMode).toBe('Fixed');
        expect(sent.packagingMode).toBe('Manual');
        expect(sent.collectionType).toBe('pick_up');
    });

    test('passes AbortSignal and returns timeout error when request exceeds timeout', async () => {
        const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
        const timeoutErr = new Error('The operation was aborted due to timeout');
        timeoutErr.name = 'TimeoutError';
        global.fetch = jest.fn().mockRejectedValue(timeoutErr);

        const res = await listShippingOriginsWithByeMoney({ jwt: JWT });
        expect(global.fetch.mock.calls[0][1].signal).toBeDefined();
        expect(res.success).toBe(false);
        expect(res.error).toContain('مهلت زمانی');
        consoleSpy.mockRestore();
    });

    test('listGeographyProvinceCitiesWithByeMoney rejects invalid provinceId without calling fetch', async () => {
        global.fetch = jest.fn();
        const result = await listGeographyProvinceCitiesWithByeMoney({ jwt: JWT, provinceId: '../cities' });
        expect(result.success).toBe(false);
        expect(result.status).toBe(400);
        expect(global.fetch).not.toHaveBeenCalled();
    });
});
