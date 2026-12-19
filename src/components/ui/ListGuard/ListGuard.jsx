import StatusMessage from '@/components/ui/StatusMessage/StatusMessage';

const normalizeEntityName = (value) => {
  const fallback = 'مورد';
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : fallback;
};

const withPersianSuffix = (label) => {
  if (label.endsWith('ی') || label.endsWith('‌ای')) {
    return label;
  }

  return `${label}${label.endsWith('ه') ? '‌ای' : 'ی'}`;
};

const resolveEntityIcon = (entity) => {
  if (entity.includes('محصول')) return 'products';
  if (entity.includes('مقاله')) return 'articles';
  if (entity.includes('دوره')) return 'courses';
  if (entity.includes('خدمت')) return 'services';
  if (entity.includes('دسته‌بندی') || entity.includes('دسته')) return 'categories';
  if (entity.includes('سوره') || entity.includes('آیه')) return 'quran';
  if (entity.includes('پیام')) return 'messages';
  if (entity.includes('نظر')) return 'comments';
  return 'inbox';
};

const ListGuard = ({
  data = [],
  hasFilters = false,
  children,
  entityName = 'مورد',
  resetLink = '/',
}) => {
  const safeData = Array.isArray(data) ? data : [];
  const normalizedEntity = normalizeEntityName(entityName);
  const indefiniteEntity = withPersianSuffix(normalizedEntity);
  const icon = resolveEntityIcon(normalizedEntity);

  if (safeData.length > 0) {
    return children;
  }

  if (hasFilters) {
    return (
      <StatusMessage
        variant="search"
        icon={icon}
        headingAs="h2"
        title={`هیچ ${indefiniteEntity} با این مشخصات یافت نشد`}
        description={`می‌توانید فیلترها را بازنشانی کنید تا تمام ${normalizedEntity}‌ها نمایش داده شوند.`}
        action={{
          label: 'مشاهده همه',
          href: resetLink || '/',
          variant: 'primary',
        }}
      />
    );
  }

  return (
    <StatusMessage
      variant="empty"
      icon={icon}
      headingAs="h2"
      title={`هنوز ${indefiniteEntity} ثبت نشده است`}
      description={`محتوای مربوط به ${normalizedEntity}‌ها به‌زودی تکمیل خواهد شد.`}
      action={{
        label: 'بازگشت به صفحه اصلی',
        href: '/',
        variant: 'primary',
      }}
    />
  );
};

export default ListGuard;
