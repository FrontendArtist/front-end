// مبدأ و آدرس نمایشی سبد/سفارش. شناسهٔ شهر به صفحه نمی‌رود.

export function pickShippingOrigin(origin) {
    if (!origin || typeof origin !== 'object') return null;
    const raw = origin.data?.attributes || origin.data || origin.attributes || origin;
    if (!raw || typeof raw !== 'object') return null;
    const id = typeof raw.originId === 'string' && raw.originId.trim()
        ? raw.originId.trim()
        : (typeof raw.id === 'string' ? raw.id.trim() : '');
    const label = typeof raw.displayName === 'string' && raw.displayName.trim()
        ? raw.displayName.trim()
        : (typeof raw.label === 'string' ? raw.label.trim() : '');
    if (!id && !label) return null;
    return { id: id || null, label: label || null };
}

export function shippingOriginText(origin) {
    const picked = pickShippingOrigin(origin);
    return picked ? (picked.label || picked.id) : null;
}

export function quotedShippingOriginText(data) {
    if (!data || typeof data !== 'object') return null;
    return shippingOriginText(data.shippingOrigin)
        || (typeof data.shippingOriginLabel === 'string' ? data.shippingOriginLabel.trim() : '')
        || (typeof data.shippingOriginId === 'string' ? data.shippingOriginId.trim() : '')
        || null;
}

const UNSET_STREET = 'ثبت‌نشده';

function hasStreet(address) {
    const street = typeof address?.fullAddress === 'string' ? address.fullAddress.trim() : '';
    return street.length > 0 && street !== UNSET_STREET;
}

export function quotedShippingAddress(data, profileAddress) {
    if (hasStreet(data?.shippingAddress)) return data.shippingAddress;
    if (hasStreet(data?.addressSnapshot)) return data.addressSnapshot;
    if (hasStreet(profileAddress)) return profileAddress;
    return null;
}
