import { batchErrorResponse, isBatchUuid, proxyCheckoutBatch } from '@/lib/checkoutBatchRoute';

export async function POST(request, { params }) {
    const { id } = await params;
    if (!isBatchUuid(id)) {
        return batchErrorResponse('BATCH_INVALID', 'شناسه دسته تسویه معتبر نیست.', 400);
    }
    let body = {};
    try {
        const text = await request.text();
        if (text.trim()) body = JSON.parse(text);
    } catch {
        return batchErrorResponse('BATCH_INVALID', 'درخواست انصراف معتبر نیست.', 400, { batchId: id.trim() });
    }
    if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length > 0) {
        return batchErrorResponse('BATCH_INVALID', 'بدنه درخواست انصراف نباید فیلد اضافی داشته باشد.', 400, { batchId: id.trim() });
    }
    return proxyCheckoutBatch({
        method: 'POST',
        path: `/${encodeURIComponent(id.trim())}/cancel`,
        body: {},
        signal: request.signal,
    });
}
