import { batchErrorResponse, isBatchUuid, proxyCheckoutBatch } from '@/lib/checkoutBatchRoute';

export async function GET(request, { params }) {
    const { id } = await params;
    if (!isBatchUuid(id)) {
        return batchErrorResponse('BATCH_INVALID', 'شناسه دسته تسویه معتبر نیست.', 400);
    }
    return proxyCheckoutBatch({
        method: 'GET',
        path: `/${encodeURIComponent(id.trim())}`,
        signal: request.signal,
    });
}
