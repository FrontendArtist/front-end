import StatusMessage from '@/components/ui/StatusMessage/StatusMessage';

const EmptyState = ({
  title = 'موردی یافت نشد',
  description,
  actionLabel,
  actionHref,
  onAction,
  icon,
  size = 'md',
  variant = 'empty',
  actions,
  className = '',
}) => {
  const action =
    actionLabel && (actionHref || onAction)
      ? {
          label: actionLabel,
          href: actionHref,
          onClick: onAction,
          variant: 'primary',
        }
      : undefined;

  return (
    <StatusMessage
      variant={variant}
      size={size}
      icon={icon}
      title={title}
      description={description}
      action={action}
      actions={actions}
      headingAs="h2"
      className={className}
    />
  );
};

export default EmptyState;
