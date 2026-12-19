import { useEffect, useId, useMemo, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, X } from 'lucide-react';
import { clamp } from '../lib/format';

/* ------------------------------ card ------------------------------ */

export function Card({
  children,
  className = '',
  hoverable = false,
  glow = false,
  style,
}: {
  children: ReactNode;
  className?: string;
  hoverable?: boolean;
  glow?: boolean;
  style?: CSSProperties;
}) {
  return (
    <div
      className={`card${hoverable ? ' hoverable' : ''}${glow ? ' glow' : ''}${
        className ? ` ${className}` : ''
      }`}
      style={style}
    >
      {children}
    </div>
  );
}

export function CardHead({
  title,
  sub,
  right,
  icon,
}: {
  title: ReactNode;
  sub?: ReactNode;
  right?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="card-head">
      <div style={{ minWidth: 0 }}>
        <div className="card-title">
          {icon}
          {title}
        </div>
        {sub ? <div className="card-sub">{sub}</div> : null}
      </div>
      {right}
    </div>
  );
}

/* ---------------------------- controls ---------------------------- */

export function Toggle({
  checked,
  onChange,
  disabled,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`switch${checked ? ' on' : ''}`}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    />
  );
}

export function SwitchRow({
  title,
  description,
  checked,
  onChange,
  disabled,
}: {
  title: string;
  description?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="switch-row">
      <div className="switch-copy">
        <strong>{title}</strong>
        {description ? <span>{description}</span> : null}
      </div>
      <Toggle checked={checked} onChange={onChange} disabled={disabled} label={title} />
    </div>
  );
}

export function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  format,
  hint,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (next: number) => void;
  format?: (value: number) => string;
  hint?: string;
}) {
  const fill = clamp(((value - min) / (max - min)) * 100, 0, 100);
  return (
    <div className="field">
      <div className="range-row">
        <span className="field-label">{label}</span>
        <span className="range-val">{format ? format(value) : value}</span>
      </div>
      <input
        className="range"
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        style={{ '--fill': `${fill}%` } as CSSProperties}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      {hint ? <span className="field-hint">{hint}</span> : null}
    </div>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
}: {
  options: Array<{ value: T; label: string; icon?: ReactNode }>;
  value: T;
  onChange: (next: T) => void;
  ariaLabel?: string;
}) {
  return (
    <div className="segmented" role="tablist" aria-label={ariaLabel}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="tab"
          aria-selected={option.value === value}
          className={`seg${option.value === value ? ' on' : ''}`}
          onClick={() => onChange(option.value)}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            {option.icon}
            {option.label}
          </span>
        </button>
      ))}
    </div>
  );
}

export function Select<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
  className = '',
  disabled,
}: {
  value: T;
  onChange: (next: T) => void;
  options: Array<{ value: T; label: string }>;
  ariaLabel?: string;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <div style={{ position: 'relative', display: 'inline-flex', minWidth: 0 }}>
      <select
        className={`select ${className}`}
        value={value}
        aria-label={ariaLabel}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value as T)}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {disabled ? null : (
        <ChevronDown
          size={13}
          style={{
            position: 'absolute',
            right: 11,
            top: '50%',
            translate: '0 -50%',
            pointerEvents: 'none',
            color: 'var(--muted)',
          }}
        />
      )}
    </div>
  );
}

/* ------------------------------ modal ----------------------------- */

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  wide = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className={`modal${wide ? ' wide' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="modal-head">
          <div>
            <h3 id={titleId}>{title}</h3>
            {description ? <p>{description}</p> : null}
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close dialog">
            <X size={15} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer ? <div className="modal-foot">{footer}</div> : null}
      </div>
    </div>,
    document.body,
  );
}

/* ------------------------------ misc ------------------------------ */

export function Empty({
  icon,
  title,
  children,
  action,
}: {
  icon: ReactNode;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <div className="empty-icon">{icon}</div>
      <strong>{title}</strong>
      {children ? <span>{children}</span> : null}
      {action ? <div style={{ marginTop: 6 }}>{action}</div> : null}
    </div>
  );
}

export function Badge({
  tone,
  children,
  className = '',
}: {
  tone?: 'violet' | 'ok' | 'warn' | 'bad' | 'ice';
  children: ReactNode;
  className?: string;
}) {
  return <span className={`badge${tone ? ` ${tone}` : ''}${className ? ` ${className}` : ''}`}>{children}</span>;
}

export function PageHeader({
  kicker,
  title,
  sub,
  actions,
}: {
  kicker: string;
  title: string;
  sub?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="page-head">
      <div style={{ minWidth: 0 }}>
        <div className="kicker">{kicker}</div>
        <h1 className="page-title">{title}</h1>
        {sub ? <p className="page-sub">{sub}</p> : null}
      </div>
      {actions ? <div className="head-actions">{actions}</div> : null}
    </div>
  );
}

/** A small inline bar/spark chart, no dependency needed. */
export function Sparkbars({
  values,
  height = 34,
  tone = 'violet',
}: {
  values: number[];
  height?: number;
  tone?: 'violet' | 'ok';
}) {
  const max = useMemo(() => Math.max(1, ...values), [values]);
  const gradient = tone === 'violet' ? 'var(--violet)' : 'var(--ok)';
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'flex-end',
        gap: 3,
        height,
      }}
      aria-hidden
    >
      {values.map((value, index) => (
        <span
          key={index}
          style={{
            flex: 1,
            minWidth: 2,
            height: `${Math.max(8, (value / max) * 100)}%`,
            borderRadius: 2,
            background: `linear-gradient(180deg, ${gradient}, rgba(232,214,171,0.25))`,
            opacity: 0.35 + (index / Math.max(1, values.length - 1)) * 0.65,
            transition: 'height 0.4s var(--ease)',
          }}
        />
      ))}
    </div>
  );
}

export function Meter({
  value,
  tone = 'violet',
}: {
  value: number;
  tone?: 'violet' | 'ok' | 'warn' | 'bad';
}) {
  return (
    <div className="meter">
      <div
        className={`meter-fill${tone === 'violet' ? '' : ` ${tone}`}`}
        style={{ width: `${clamp(value, 0, 100)}%` }}
      />
    </div>
  );
}

export function useCopy(): [(text: string, label?: string) => void, boolean] {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);
  return [
    (text: string) => {
      void navigator.clipboard.writeText(text).then(
        () => setCopied(true),
        () => setCopied(false),
      );
    },
    copied,
  ];
}
