'use client';

import StatusMessage from '@/components/ui/StatusMessage/StatusMessage';

const DEFAULT_MESSAGE = 'برقراری ارتباط با سرور امکان‌پذیر نیست.';
const DEFAULT_DESCRIPTION =
  'داده‌ها به دلیل اختلال موقت در ارتباط با سرور بارگذاری نشدند. لطفاً پس از دقایقی مجدداً تلاش کنید.';

export default function ServerErrorBlock({
  message = DEFAULT_MESSAGE,
  description = DEFAULT_DESCRIPTION,
  size = 'lg',
  onRetry,
  className = '',
}) {
  return (
    <StatusMessage
      variant="error"
      icon="wifi-off"
      size={size}
      title={message}
      description={description}
      showRetry
      onRetry={onRetry}
      headingAs="h3"
      className={className}
    />
  );
}
