import { useEffect, useState } from 'react';
import { Icon } from './Icon';
import { useToast } from './Toast';

type ButtonVariant = 'default' | 'primary' | 'ghost' | 'danger';
type ButtonSize = 'md' | 'sm';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: string;
  loading?: boolean;
}

export function Button({
  variant = 'default',
  size = 'md',
  icon,
  loading = false,
  className = '',
  children,
  disabled,
  ...props
}: ButtonProps) {
  const classes = [
    'btn',
    variant !== 'default' ? variant : '',
    size === 'sm' ? 'sm' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <button className={classes} type="button" disabled={disabled || loading} {...props}>
      {loading ? <span className="spinner" /> : icon ? <Icon name={icon} /> : null}
      {children}
    </button>
  );
}

interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  icon: string;
  label: string;
  tone?: 'default' | 'danger';
}

export function IconButton({ icon, label, tone = 'default', className = '', ...props }: IconButtonProps) {
  return (
    <button
      className={`icon-btn ${tone === 'danger' ? 'danger' : ''} ${className}`.trim()}
      type="button"
      aria-label={label}
      title={label}
      {...props}
    >
      <Icon name={icon} />
    </button>
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="loading-panel">
      <span className="spinner" />
      {label ? <span>{label}</span> : null}
    </div>
  );
}

export function Badge({ children, tone = '' }: { children: React.ReactNode; tone?: string }) {
  return <span className={`badge ${tone}`.trim()}>{children}</span>;
}

export function ActionBadge({ action }: { action: 'Proxy' | 'Direct' | 'Block' | 'NotFound' }) {
  const map = {
    Proxy: ['proxy', '代理'],
    Direct: ['direct', '直连'],
    Block: ['block', '阻断'],
    NotFound: ['continue', '继续'],
  } as const;
  const [tone, label] = map[action];
  return (
    <span className={`badge ${tone}`}>
      <span className="bdot" />
      {label}
    </span>
  );
}

export function PageHead({
  eyebrow,
  title,
  intro,
  actions,
}: {
  eyebrow?: string;
  title: string;
  intro?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="page-head">
      <div>
        {eyebrow ? <div className="eyebrow">{eyebrow}</div> : null}
        <h1>{title}</h1>
        {intro ? <p className="page-intro">{intro}</p> : null}
      </div>
      {actions ? <div className="actions">{actions}</div> : null}
    </div>
  );
}

export function ErrorState({
  title = '加载失败',
  message,
  onRetry,
  action,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
  action?: React.ReactNode;
}) {
  return (
    <div className="error-state">
      <Icon name="alert" />
      <div>
        <div className="error-title">{title}</div>
        <div className="error-message">{message}</div>
      </div>
      <div className="error-actions">
        {action}
        {onRetry ? (
          <Button size="sm" icon="refresh" onClick={onRetry}>
            重试
          </Button>
        ) : null}
      </div>
    </div>
  );
}

export function EmptyState({
  icon = 'inbox',
  title,
  description,
  actions,
}: {
  icon?: string;
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="empty-state">
      <div className="empty-icon">
        <Icon name={icon} />
      </div>
      <h3>{title}</h3>
      {description ? <p>{description}</p> : null}
      {actions ? <div className="actions">{actions}</div> : null}
    </div>
  );
}

export function CopyButton({ value, label = '复制' }: { value: string; label?: string }) {
  const { notify } = useToast();
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(value);
      } else {
        const area = document.createElement('textarea');
        area.value = value;
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        area.remove();
      }
      setCopied(true);
      notify('已复制到剪贴板');
      window.setTimeout(() => setCopied(false), 1200);
    } catch {
      notify('复制失败，请手动选择文本', 'error');
    }
  }

  return (
    <button className="copy-btn" type="button" onClick={copy} aria-label={label} title={label}>
      <Icon name={copied ? 'check' : 'copy'} />
    </button>
  );
}

export function Field({
  label,
  htmlFor,
  error,
  help,
  optional,
  children,
}: {
  label: string;
  htmlFor?: string;
  error?: string;
  help?: React.ReactNode;
  optional?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="field">
      <label className="field-label" htmlFor={htmlFor}>
        <span>{label}</span>
        {optional ? <span className="optional">可选</span> : null}
      </label>
      {children}
      {error ? <div className="field-error">{error}</div> : null}
      {help ? <div className="field-help">{help}</div> : null}
    </div>
  );
}

export function Kv({
  label,
  value,
  copy,
  plain,
}: {
  label: string;
  value: React.ReactNode;
  copy?: string;
  plain?: boolean;
}) {
  return (
    <div className="kv">
      <div className="kv-label">{label}</div>
      <div className={`kv-value ${plain ? 'plain' : ''}`.trim()}>{value}</div>
      {copy ? <CopyButton value={copy} label={`复制 ${label}`} /> : null}
    </div>
  );
}

/**
 * The standalone app owns document.title. Inside DSH the host owns it, so this
 * stays a no-op; page titles remain visible in the in-page breadcrumb.
 */
export function useDocumentTitle(_title: string) {
  // Intentionally empty: document.title belongs to DSH.
}

export function useDebouncedValue<T>(value: T, delay = 250): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}
