/**
 * I18 / SHIP-ADMIN-A: تست routeهای سروری مدیریت مناطق و مبدأهای ارسال.
 */
import { getServerSession } from 'next-auth/next';
import * as lib from '@/lib/byeMoneyShipping';
import { GET as listRegionsRoute, POST as createRegionRoute } from '../shipping-regions/route';
import { PUT as updateRegionRoute } from '../shipping-regions/[regionId]/route';
import { GET as listOriginsRoute, POST as createOriginRoute } from './route';
import { GET as getOriginRoute, PUT as updateOriginRoute } from './[originId]/route';
import { PUT as setOriginStatusRoute } from './[originId]/status/route';
import { PUT as updateSenderProfileRoute } from './[originId]/sender-profile/route';
import { GET as getOriginSettingsRoute, PUT as upsertOriginSettingsRoute } from './[originId]/settings/route';

jest.mock('next-auth/next', () => ({ getServerSession: jest.fn() }));
jest.mock('@/lib/auth', () => {
    const { isUserAdmin } = jest.requireActual('@/lib/auth');
    return { authOptions: {}, isUserAdmin };
});
jest.mock('@/lib/byeMoneyShipping', () => ({
    listShippingRegionsWithByeMoney: jest.fn(),
    createShippingRegionWithByeMoney: jest.fn(),
    updateShippingRegionWithByeMoney: jest.fn(),
    listShippingOriginsWithByeMoney: jest.fn(),
    getShippingOriginWithByeMoney: jest.fn(),
    createShippingOriginWithByeMoney: jest.fn(),
    updateShippingOriginWithByeMoney: jest.fn(),
    setShippingOriginStatusWithByeMoney: jest.fn(),
    updateShippingOriginSenderProfileWithByeMoney: jest.fn(),
    getShippingOriginSettingsWithByeMoney: jest.fn(),
    upsertShippingOriginSettingsWithByeMoney: jest.fn(),
}));
jest.mock('next/server', () => ({
    NextResponse: Object.assign(function NextResponse(body, init) { return { body, status: init?.status || 200 }; }, {
        json: (body, init) => ({ body, status: init?.status || 200 }),
    }),
}));

const JWT = 'admin-server-jwt';
const params = (value) => ({ params: Promise.resolve(value) });
const jsonReq = (body) => ({ json: async () => body });

describe('shipping admin API routes', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        getServerSession.mockResolvedValue({
            user: { jwt: JWT, role: { type: 'administrator' } },
        });
    });

    test('returns 401 when unauthenticated', async () => {
        getServerSession.mockResolvedValue(null);
        const res = await listRegionsRoute();
        expect(res.status).toBe(401);
        expect(lib.listShippingRegionsWithByeMoney).not.toHaveBeenCalled();
    });

    test('returns 403 when user is not admin', async () => {
        getServerSession.mockResolvedValue({
            user: { jwt: JWT, role: { type: 'authenticated' } },
        });
        const res = await listOriginsRoute({ url: 'http://x/api/admin/shipping-origins' });
        expect(res.status).toBe(403);
        expect(lib.listShippingOriginsWithByeMoney).not.toHaveBeenCalled();
    });

    test('passes through 403 from ByeMoney when admin lacks Courses.Manage', async () => {
        lib.listShippingRegionsWithByeMoney.mockResolvedValue({
            success: false,
            status: 403,
            error: 'شما مجوز انجام این عملیات را ندارید.',
        });

        const res = await listRegionsRoute();
        expect(res.status).toBe(403);
        expect(res.body.success).toBe(false);
    });

    test('GET origins forwards parsed regionId and isActive filters', async () => {
        lib.listShippingOriginsWithByeMoney.mockResolvedValue({ success: true, data: [] });
        const res = await listOriginsRoute({
            url: 'http://x/api/admin/shipping-origins?regionId=reg-1&isActive=true',
        });

        expect(res.status).toBe(200);
        expect(lib.listShippingOriginsWithByeMoney).toHaveBeenCalledWith({
            jwt: JWT,
            regionId: 'reg-1',
            isActive: true,
        });
    });

    test('POST origin strips isActive/senderProfile and forwards only Stage A fields', async () => {
        lib.createShippingOriginWithByeMoney.mockResolvedValue({
            success: true,
            data: { id: 'o1', originId: 'rasht', isActive: false },
        });

        const res = await createOriginRoute(jsonReq({
            originId: 'rasht',
            displayName: 'رشت',
            regionId: 'reg-1',
            isActive: true,
            senderProfile: { mobileNo: '09120000000' },
        }));

        expect(res.status).toBe(200);
        expect(lib.createShippingOriginWithByeMoney).toHaveBeenCalledWith({
            jwt: JWT,
            payload: {
                originId: 'rasht',
                displayName: 'رشت',
                regionId: 'reg-1',
            },
        });
    });

    test('POST origin rejects invalid body with 400', async () => {
        const res = await createOriginRoute(jsonReq({ originId: 'rasht' }));
        expect(res.status).toBe(400);
        expect(lib.createShippingOriginWithByeMoney).not.toHaveBeenCalled();
    });

    test('POST region forwards allowed fields with default isActive false', async () => {
        lib.createShippingRegionWithByeMoney.mockResolvedValue({
            success: true,
            data: { id: 'reg-new', code: 'central', displayName: 'مرکز', isActive: false },
        });

        const res = await createRegionRoute(jsonReq({
            code: 'central',
            displayName: 'مرکز',
            extraField: 'ignored',
        }));

        expect(res.status).toBe(200);
        expect(lib.createShippingRegionWithByeMoney).toHaveBeenCalledWith({
            jwt: JWT,
            payload: {
                code: 'central',
                displayName: 'مرکز',
                isActive: false,
            },
        });
    });

    test('POST region rejects invalid body with 400 and passes through 409 duplicate', async () => {
        const missingName = await createRegionRoute(jsonReq({ code: 'central' }));
        expect(missingName.status).toBe(400);
        const badActive = await createRegionRoute(jsonReq({ code: 'central', displayName: 'مرکز', isActive: 'yes' }));
        expect(badActive.status).toBe(400);
        expect(lib.createShippingRegionWithByeMoney).not.toHaveBeenCalled();

        lib.createShippingRegionWithByeMoney.mockResolvedValueOnce({
            success: false,
            status: 409,
            code: 'REGION_ALREADY_EXISTS',
            errorCode: 'REGION_ALREADY_EXISTS',
            error: 'منطقهٔ ارسال با این کد قبلاً ثبت شده است.',
        });
        const dup = await createRegionRoute(jsonReq({ code: 'north', displayName: 'شمال', isActive: true }));
        expect(dup.status).toBe(409);
        expect(dup.body.code).toBe('REGION_ALREADY_EXISTS');
    });

    test('PUT region forwards only displayName and isActive with regionId param', async () => {
        lib.updateShippingRegionWithByeMoney.mockResolvedValue({ success: true, data: { id: 'reg-1' } });
        const res = await updateRegionRoute(
            jsonReq({ displayName: 'شمال جدید', isActive: false, code: 'hacked' }),
            params({ regionId: 'reg-1' }),
        );

        expect(res.status).toBe(200);
        expect(lib.updateShippingRegionWithByeMoney).toHaveBeenCalledWith({
            jwt: JWT,
            regionId: 'reg-1',
            payload: { displayName: 'شمال جدید', isActive: false },
        });
    });

    test('PUT region rejects empty update body with 400', async () => {
        const res = await updateRegionRoute(jsonReq({}), params({ regionId: 'reg-1' }));
        expect(res.status).toBe(400);
        expect(lib.updateShippingRegionWithByeMoney).not.toHaveBeenCalled();
    });

    test('PUT origin forwards only displayName and regionId with originId slug', async () => {
        lib.updateShippingOriginWithByeMoney.mockResolvedValue({ success: true, data: { originId: 'ramsar' } });
        const res = await updateOriginRoute(
            jsonReq({ displayName: 'رامسر جدید', regionId: 'reg-2', isActive: true }),
            params({ originId: 'ramsar' }),
        );

        expect(res.status).toBe(200);
        expect(lib.updateShippingOriginWithByeMoney).toHaveBeenCalledWith({
            jwt: JWT,
            originId: 'ramsar',
            payload: { displayName: 'رامسر جدید', regionId: 'reg-2' },
        });
    });

    test('PUT origin status passes through 409 conflict', async () => {
        lib.setShippingOriginStatusWithByeMoney.mockResolvedValue({
            success: false,
            status: 409,
            code: 'SHIPPING_ORIGIN_CONCURRENT_CHANGE',
            error: 'تغییر هم‌زمان رخ داد.',
        });

        const res = await setOriginStatusRoute(
            jsonReq({ isActive: true }),
            params({ originId: 'ramsar' }),
        );

        expect(res.status).toBe(409);
        expect(res.body.code).toBe('SHIPPING_ORIGIN_CONCURRENT_CHANGE');
    });

    test('PUT origin status rejects non-boolean isActive with 400', async () => {
        const res = await setOriginStatusRoute(
            jsonReq({ isActive: 'yes' }),
            params({ originId: 'ramsar' }),
        );

        expect(res.status).toBe(400);
        expect(lib.setShippingOriginStatusWithByeMoney).not.toHaveBeenCalled();
    });

    test('GET origin detail forwards originId and returns senderProfile', async () => {
        lib.getShippingOriginWithByeMoney.mockResolvedValue({
            success: true,
            data: { originId: 'ramsar', senderProfile: { cityId: 12 } },
        });

        const res = await getOriginRoute({}, params({ originId: 'ramsar' }));
        expect(res.status).toBe(200);
        expect(res.body.data.senderProfile.cityId).toBe(12);
    });

    test('PUT sender-profile allows explicit null and strips extra isActive field', async () => {
        lib.updateShippingOriginSenderProfileWithByeMoney.mockResolvedValue({
            success: true,
            data: { originId: 'ramsar', senderProfile: null },
        });

        const res = await updateSenderProfileRoute(
            jsonReq({ senderProfile: null, isActive: true }),
            params({ originId: 'ramsar' }),
        );
        expect(res.status).toBe(200);
        expect(lib.updateShippingOriginSenderProfileWithByeMoney).toHaveBeenCalledWith({
            jwt: JWT,
            originId: 'ramsar',
            senderProfile: null,
        });
    });

    test('PUT sender-profile rejects missing senderProfile key and passes through 400 validation errors from lib', async () => {
        const missing = await updateSenderProfileRoute(jsonReq({}), params({ originId: 'ramsar' }));
        expect(missing.status).toBe(400);
        expect(lib.updateShippingOriginSenderProfileWithByeMoney).not.toHaveBeenCalled();

        lib.updateShippingOriginSenderProfileWithByeMoney.mockResolvedValueOnce({
            success: false,
            status: 400,
            error: 'عرض و طول جغرافیایی باید هر دو با هم ثبت یا هر دو خالی باشند.',
            fieldErrors: { lat: 'جفت نامعتبر', lon: 'جفت نامعتبر' },
        });
        const badCoords = await updateSenderProfileRoute(
            jsonReq({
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
            }),
            params({ originId: 'ramsar' }),
        );
        expect(badCoords.status).toBe(400);
        expect(badCoords.body.fieldErrors).toBeTruthy();
        expect(lib.updateShippingOriginSenderProfileWithByeMoney).toHaveBeenCalledTimes(1);
    });

    test('GET settings distinguishes ORIGIN_SETTING_NOT_FOUND from ORIGIN_NOT_FOUND', async () => {
        lib.getShippingOriginSettingsWithByeMoney.mockResolvedValueOnce({
            success: false,
            status: 404,
            code: 'ORIGIN_SETTING_NOT_FOUND',
            errorCode: 'ORIGIN_SETTING_NOT_FOUND',
            error: 'تنظیمات یافت نشد.',
        });

        const res = await getOriginSettingsRoute({}, params({ originId: 'ramsar' }));
        expect(res.status).toBe(404);
        expect(res.body.code).toBe('ORIGIN_SETTING_NOT_FOUND');
    });

    test('PUT settings delegates validation to lib once and passes through 400 fieldErrors', async () => {
        lib.upsertShippingOriginSettingsWithByeMoney.mockResolvedValueOnce({
            success: false,
            status: 400,
            error: 'مبلغ بسته‌بندی الزامی است.',
            fieldErrors: { packagingAmountInNoor: 'مبلغ بسته‌بندی الزامی است.' },
        });
        const noPack = await upsertOriginSettingsRoute(
            jsonReq({
                costMode: 'Postex',
                fixedAmountInNoor: null,
                freeShippingThresholdInNoor: 0,
                packagingMode: 'Postex',
                packagingAmountInNoor: null,
                collectionType: 'pick_up',
                courierCode: 'IR_POST',
                serviceType: 'EXPRESS',
            }),
            params({ originId: 'ramsar' }),
        );
        expect(noPack.status).toBe(400);
        expect(noPack.body.fieldErrors.packagingAmountInNoor).toBeTruthy();
        expect(lib.upsertShippingOriginSettingsWithByeMoney).toHaveBeenCalledTimes(1);
    });

    test('PUT settings forwards raw payload to lib and returns normalized response', async () => {
        lib.upsertShippingOriginSettingsWithByeMoney.mockResolvedValue({
            success: true,
            data: { originId: 'ramsar', costMode: 'Postex' },
        });

        const res = await upsertOriginSettingsRoute(
            jsonReq({
                costMode: 'Postex',
                fixedAmountInNoor: null,
                freeShippingThresholdInNoor: 0,
                packagingMode: 'Postex',
                packagingAmountInNoor: 15000,
                collectionType: 'postex_drop_off',
                courierCode: 'ir_post',
                serviceType: 'express',
                isActive: true,
            }),
            params({ originId: 'ramsar' }),
        );

        expect(res.status).toBe(200);
        expect(lib.upsertShippingOriginSettingsWithByeMoney).toHaveBeenCalledWith({
            jwt: JWT,
            originId: 'ramsar',
            payload: {
                costMode: 'Postex',
                fixedAmountInNoor: null,
                freeShippingThresholdInNoor: 0,
                packagingMode: 'Postex',
                packagingAmountInNoor: 15000,
                collectionType: 'postex_drop_off',
                courierCode: 'ir_post',
                serviceType: 'express',
                isActive: true,
            },
        });
    });

    test('PUT settings passes through 409 SHIPPING_ORIGIN_CONCURRENT_CHANGE', async () => {
        lib.upsertShippingOriginSettingsWithByeMoney.mockResolvedValue({
            success: false,
            status: 409,
            code: 'SHIPPING_ORIGIN_CONCURRENT_CHANGE',
            errorCode: 'SHIPPING_ORIGIN_CONCURRENT_CHANGE',
            error: 'تغییر هم‌زمان رخ داد.',
        });

        const res = await upsertOriginSettingsRoute(
            jsonReq({
                costMode: 'Postex',
                fixedAmountInNoor: null,
                freeShippingThresholdInNoor: null,
                packagingMode: 'Manual',
                packagingAmountInNoor: 0,
                collectionType: 'courier_drop_off',
                courierCode: 'IR_POST',
                serviceType: 'EXPRESS',
            }),
            params({ originId: 'ramsar' }),
        );
        expect(res.status).toBe(409);
        expect(res.body.code).toBe('SHIPPING_ORIGIN_CONCURRENT_CHANGE');
    });
});
