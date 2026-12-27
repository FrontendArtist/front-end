'use client';

import { useEffect, useState } from 'react';

export const LOCALITIES_LOADING_MESSAGE = 'فهرست استان و شهر هنوز آماده نیست. لطفاً کمی بعد دوباره تلاش کنید.';
export const LOCALITIES_LOAD_ERROR_MESSAGE = 'بارگذاری فهرست استان و شهر ناموفق بود.';
export const LOCALITY_REQUIRED_MESSAGE = 'لطفاً استان و شهر را انتخاب کنید.';
export const LOCALITY_UNRESOLVED_MESSAGE = 'شناسه رسمی شهر مشخص نیست؛ لطفاً انتخاب شهر را بررسی کنید یا با پشتیبانی تماس بگیرید.';

export function localitySubmitError(selection) {
    if (!selection || selection.status === 'loading') return LOCALITIES_LOADING_MESSAGE;
    if (selection.status === 'error') return LOCALITIES_LOAD_ERROR_MESSAGE;
    if (!selection.province || !selection.city) return LOCALITY_REQUIRED_MESSAGE;
    if (!selection.cityLink) return LOCALITY_UNRESOLVED_MESSAGE;
    return '';
}

function cityItemName(city) {
    return typeof city === 'object' && city !== null ? city.name : String(city || '');
}

function cityItemDocId(city) {
    return typeof city?.documentId === 'string' ? city.documentId.trim() || null : null;
}

function provinceCities(localities, province) {
    return (Array.isArray(localities) ? localities : [])
        .filter((item) => item?.name === province)
        .flatMap((item) => Array.isArray(item.cities) ? item.cities : []);
}

export function resolveOfficialPair(localities, province, city, cityLink = null) {
    const provinceName = typeof province === 'string' ? province.trim() : '';
    const cityName = typeof city === 'string' ? city.trim() : '';
    const row = Array.isArray(localities)
        ? localities.find((item) => item?.name === provinceName)
        : undefined;

    if (!row) {
        return { province: '', city: '', cityLink: null };
    }
    const matches = provinceCities(localities, row.name).filter((item) => cityItemName(item) === cityName);
    if (!matches.length) {
        return { province: row.name, city: '', cityLink: null };
    }
    const ids = [...new Set(matches.map(cityItemDocId).filter(Boolean))];
    const resolvedId = ids.includes(cityLink)
        ? cityLink
        : ids.length === 1 && matches.every((item) => cityItemDocId(item) === ids[0]) ? ids[0] : null;
    return { province: row.name, city: cityName, cityLink: resolvedId };
}

/**
 * Province and city selects bound to official name strings.
 * An unknown saved pair is cleared so the form cannot submit it.
 */
export default function ProvinceCitySelects({
    province,
    city,
    cityLink = null,
    onChange,
    selectionRef,
    disabled = false,
    groupClassName,
    labelClassName,
    controlClassName,
    requiredMarkClassName,
    provinceId = 'province',
    cityId = 'city',
}) {
    const [localities, setLocalities] = useState([]);
    const [status, setStatus] = useState('loading');
    const [requestId, setRequestId] = useState(0);

    useEffect(() => {
        let cancelled = false;
        setStatus('loading');

        (async () => {
            try {
                const response = await fetch('/api/localities');
                const body = await response.json().catch(() => ({}));
                if (!response.ok || !Array.isArray(body?.data)) {
                    throw new Error(body?.message || LOCALITIES_LOAD_ERROR_MESSAGE);
                }
                if (!cancelled) {
                    setLocalities(body.data);
                    setStatus('ready');
                }
            } catch {
                if (!cancelled) {
                    setLocalities([]);
                    setStatus('error');
                }
            }
        })();

        return () => {
            cancelled = true;
        };
    }, [requestId]);

    useEffect(() => {
        if (status !== 'ready') return;
        const next = resolveOfficialPair(localities, province, city, cityLink);
        const currentProvince = typeof province === 'string' ? province : '';
        const currentCity = typeof city === 'string' ? city : '';
        if (next.province !== currentProvince || next.city !== currentCity || next.cityLink !== cityLink) {
            onChange(next);
        }
    }, [status, localities, province, city, cityLink, onChange]);

    const resolved = resolveOfficialPair(localities, province, city, cityLink);
    const provinceValue = resolved.province;
    const cities = provinceCities(localities, provinceValue);
    const cityValue = resolved.city;
    const fieldsDisabled = disabled || status !== 'ready';

    if (selectionRef) {
        selectionRef.current = {
            status,
            province: provinceValue,
            city: cityValue,
            cityLink: resolved.cityLink,
        };
    }

    const handleProvinceChange = (event) => {
        onChange({ province: event.target.value, city: '', cityLink: null });
    };

    const handleCityChange = (event) => {
        const nextCityName = event.target.value;
        onChange(resolveOfficialPair(localities, provinceValue, nextCityName));
    };

    return (
        <>
            <div className={groupClassName}>
                <label htmlFor={provinceId} className={labelClassName}>
                    استان
                    <span className={requiredMarkClassName}>*</span>
                </label>
                <select
                    id={provinceId}
                    name="province"
                    className={controlClassName}
                    value={provinceValue}
                    onChange={handleProvinceChange}
                    disabled={fieldsDisabled}
                    required
                    aria-busy={status === 'loading'}
                >
                    <option value="">انتخاب استان</option>
                    {[...new Set(localities.map((item) => item.name))].map((name) => (
                        <option key={name} value={name}>
                            {name}
                        </option>
                    ))}
                </select>
                {status === 'loading' && <p>در حال بارگذاری فهرست استان و شهر...</p>}
                {status === 'error' && (
                    <p>
                        {LOCALITIES_LOAD_ERROR_MESSAGE}{' '}
                        <button type="button" onClick={() => setRequestId((id) => id + 1)}>
                            تلاش مجدد
                        </button>
                    </p>
                )}
            </div>

            <div className={groupClassName}>
                <label htmlFor={cityId} className={labelClassName}>
                    شهر
                    <span className={requiredMarkClassName}>*</span>
                </label>
                <select
                    id={cityId}
                    name="city"
                    className={controlClassName}
                    value={cityValue}
                    onChange={handleCityChange}
                    disabled={fieldsDisabled || !provinceValue}
                    required
                >
                    <option value="">{provinceValue ? 'انتخاب شهر' : 'ابتدا استان را انتخاب کنید'}</option>
                    {[...new Set(cities.map(cityItemName))].map((cityName) => {
                        return (
                            <option key={cityName} value={cityName}>
                                {cityName}
                            </option>
                        );
                    })}
                </select>
            </div>
        </>
    );
}
