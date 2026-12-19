'use client';

import StatusMessage from '@/components/ui/StatusMessage/StatusMessage';

/**
 * کامپوننت مشترک نمایش وضعیت سبد خرید خالی
 * مورد استفاده در صفحات /cart و /checkout
 */
export default function EmptyCartState({
  title = 'سبد خرید شما خالی است',
  description = 'هنوز محصول یا دوره‌ای به سبد خرید خود اضافه نکرده‌اید.',
}) {
  return (
    <StatusMessage
      variant="empty"
      icon="cart"
      size="lg"
      headingAs="h2"
      title={title}
      description={description}
      actions={[
        { label: 'فروشگاه', href: '/products', variant: 'primary' },
        { label: 'دوره‌ها', href: '/courses', variant: 'secondary' },
      ]}
    />
  );
}
