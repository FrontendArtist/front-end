// گروه‌بندی فقط بر اساس خرید مشترک تأییدشدهٔ بای‌مانی، بدون تغییر هویت سفارش‌ها.
export function groupSharedCheckoutOrders(orders) {
    const groups = [];
    const byBatch = new Map();
    for (const row of orders) {
        const order = row.attributes || row;
        const batch = order.sharedCheckout;
        if ((order.source === 'byemoney' || row.source === 'byemoney') && batch?.id && batch.orderCount > 1) {
            let group = byBatch.get(batch.id);
            if (!group) {
                group = { key: `batch:${batch.id}`, batch, orders: [] };
                byBatch.set(batch.id, group);
                groups.push(group);
            }
            group.orders.push(row);
        } else {
            groups.push({ key: `order:${order.source || row.source || 'legacy'}:${row.documentId || row.id || row.orderId}`, batch: null, orders: [row] });
        }
    }
    return groups;
}