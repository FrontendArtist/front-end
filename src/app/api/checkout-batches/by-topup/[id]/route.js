import { batchErrorResponse, isBatchUuid, proxyCheckoutBatch } from '@/lib/checkoutBatchRoute';

export async function GET(request, { params }) {
    const { id } = await params;
    if (!isBatchUuid(id)) {
        return batchErrorResponse('BATCH_INVALID', 'شناسه درخواست شارژ معتبر نیست.', 400);
    }
    return proxyCheckoutBatch({
        method: 'GET',
        path: `/by-topup/${encodeURIComponent(id.trim())}`,
        signal: request.signal,
    });
}
