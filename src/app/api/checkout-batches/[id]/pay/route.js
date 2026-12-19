import { batchErrorResponse, isBatchUuid, proxyCheckoutBatch } from '@/lib/checkoutBatchRoute';

export async function POST(request, { params }) {
    const { id } = await params;
    if (!isBatchUuid(id)) {
        return batchErrorResponse('BATCH_INVALID', 'شناسه دسته تسویه معتبر نیست.', 400);
    }
    let body;
    try {
        body = await request.json();
    } catch {
        return batchErrorResponse('BATCH_INVALID', 'درخواست پرداخت معتبر نیست.', 400);
    }
    if (!body || typeof body !== 'object' || Array.isArray(body) || !isBatchUuid(body.quoteVersion) || Object.keys(body).some((key) => key !== 'quoteVersion')) {
        return batchErrorResponse('BATCH_INVALID', 'نسخه پیشنهاد قیمت معتبر نیست.', 400, { batchId: id.trim() });
    }
    return proxyCheckoutBatch({
        method: 'POST',
        path: `/${encodeURIComponent(id.trim())}/pay`,
        body: { quoteVersion: body.quoteVersion.trim() },
        signal: request.signal,
    });
}
