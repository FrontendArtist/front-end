'use client';

import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import clsx from 'clsx';
import {
  AlertTriangle,
  BookOpen,
  Briefcase,
  FileText,
  GraduationCap,
  HelpCircle,
  Inbox,
  Info,
  LayoutGrid,
  Mail,
  MessageSquare,
  PackageOpen,
  ReceiptText,
  RefreshCw,
  SearchX,
  ShoppingBag,
  Sparkles,
  Tag,
  Wallet,
  WifiOff,
} from 'lucide-react';
import styles from './StatusMessage.module.scss';

const ICON_MAP = {
  products: PackageOpen,
  categories: LayoutGrid,
  articles: FileText,
  courses: GraduationCap,
  services: Briefcase,
  search: SearchX,
  cart: ShoppingBag,
  orders: ReceiptText,
  comments: MessageSquare,
  messages: Mail,
  faq: HelpCircle,
  quran: BookOpen,
  tag: Tag,
  wallet: Wallet,
  sparkles: Sparkles,
  'wifi-off': WifiOff,
  error: AlertTriangle,
  warning: AlertTriangle,
  info: Info,
  inbox: Inbox,
};

const DEFAULT_ICON_BY_VARIANT = {
  empty: 'inbox',
  search: 'search',
  error: 'wifi-off',
  warning: 'warning',
  info: 'info',
};

const DEFAULT_TITLE_BY_VARIANT = {
  empty: 'موردی یافت نشد',
  search: 'نتیجه‌ای یافت نشد',
  error: 'برقراری ارتباط با سرور امکان‌پذیر نیست',
  warning: 'توجه',
  info: 'اطلاعیه',
};

const ICON_SIZE_BY_SIZE = {
  sm: 24,
  md: 28,
  lg: 32,
};

const VARIANT_CLASS = {
  empty: styles.variantEmpty,
  search: styles.variantSearch,
  error: styles.variantError,
  warning: styles.variantWarning,
  info: styles.variantInfo,
};

const SIZE_CLASS = {
  sm: styles.sizeSm,
  md: styles.sizeMd,
  lg: styles.sizeLg,
};

export default function StatusMessage({
  variant = 'empty',
  size = 'md',
  icon,
  title,
  description,
  hint,
  action,
  actions,
  showRetry = false,
  retryLabel = 'تلاش مجدد',
  onRetry,
  headingAs = 'h3',
  className = '',
}) {
  const router = useRouter();

  const resolvedVariant = VARIANT_CLASS[variant] ? variant : 'empty';
  const resolvedSize = SIZE_CLASS[size] ? size : 'md';
  const resolvedTitle = title ?? DEFAULT_TITLE_BY_VARIANT[resolvedVariant];
  const iconSize = ICON_SIZE_BY_SIZE[resolvedSize];

  const renderIcon = () => {
    if (React.isValidElement(icon)) {
      return icon;
    }
    const key =
      typeof icon === 'string' && ICON_MAP[icon]
        ? icon
        : DEFAULT_ICON_BY_VARIANT[resolvedVariant];
    const IconComponent = ICON_MAP[key] || Inbox;
    return <IconComponent size={iconSize} strokeWidth={1.65} aria-hidden="true" />;
  };

  const handleRetry = () => {
    if (typeof onRetry === 'function') {
      onRetry();
      return;
    }
    router.refresh();
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  const resolvedActions = [];
  if (action && action.label) {
    resolvedActions.push(action);
  }
  if (Array.isArray(actions)) {
    for (const item of actions) {
      if (item && item.label) {
        resolvedActions.push(item);
      }
    }
  }

  const HeadingTag = headingAs === 'h2' || headingAs === 'p' ? headingAs : 'h3';
  const isError = resolvedVariant === 'error';
  const hasButtons = resolvedActions.length > 0 || showRetry;

  return (
    <div
      className={clsx(
        styles.wrapper,
        VARIANT_CLASS[resolvedVariant],
        SIZE_CLASS[resolvedSize],
        className
      )}
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? 'assertive' : 'polite'}
    >
      <div className={styles.card}>
        <div className={styles.iconBadge} aria-hidden="true">
          {renderIcon()}
        </div>

        {resolvedTitle ? (
          <HeadingTag className={styles.title}>{resolvedTitle}</HeadingTag>
        ) : null}

        {description ? <p className={styles.description}>{description}</p> : null}

        {hint ? <p className={styles.hint}>{hint}</p> : null}

        {hasButtons ? (
          <div className={styles.actions}>
            {resolvedActions.map((item, idx) => {
              const btnClass =
                item.variant === 'secondary' ? styles.btnSecondary : styles.btnPrimary;
              if (item.href) {
                return (
                  <Link
                    key={`${item.label}-${idx}`}
                    href={item.href}
                    className={clsx(styles.btn, btnClass)}
                  >
                    {item.label}
                  </Link>
                );
              }
              return (
                <button
                  key={`${item.label}-${idx}`}
                  type="button"
                  onClick={item.onClick}
                  className={clsx(styles.btn, btnClass)}
                >
                  {item.label}
                </button>
              );
            })}

            {showRetry ? (
              <button
                type="button"
                onClick={handleRetry}
                className={clsx(styles.btn, styles.btnSecondary, styles.retryBtn)}
              >
                <RefreshCw
                  size={16}
                  className={styles.retryIcon}
                  aria-hidden="true"
                />
                <span>{retryLabel}</span>
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
