import { proxyCheckoutBatch } from '@/lib/checkoutBatchRoute';

export async function GET(request) {
    return proxyCheckoutBatch({
        method: 'GET',
        path: '/active',
        signal: request.signal,
    });
}
