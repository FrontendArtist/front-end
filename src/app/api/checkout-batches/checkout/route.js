import { batchErrorResponse, parseBatchSelection, proxyCheckoutBatch } from '@/lib/checkoutBatchRoute';

export async function POST(request) {
    let body;
    try {
        body = await request.json();
    } catch {
        return batchErrorResponse('BATCH_INVALID', 'درخواست سبد معتبر نیست.', 400);
    }
    const parsed = parseBatchSelection(body, { requireBatchId: true, allowReplaceTarget: true });
    if (parsed.error) {
        return batchErrorResponse('BATCH_INVALID', parsed.error, 400);
    }
    return proxyCheckoutBatch({
        method: 'POST',
        path: '/checkout',
        body: parsed.value,
        signal: request.signal,
    });
}
