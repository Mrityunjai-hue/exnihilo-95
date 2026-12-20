/**
 * ui.tsx — ExNihilo Studio Complete Design System Component Kit
 *
 * Every Studio screen, dropdown, modal, drawer, switch, table, and navigation control
 * composes strictly from these primitives and `src/styles/studio.css` tokens.
 * Zero native browser <select> popups. Zero .win95-* chrome bleed.
 */

'use client';

import React, { useEffect, useRef, useState } from 'react';

/* ── 1. StudioButton ──────────────────────────────────────────────────────── */
export interface StudioButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md';
}

export const StudioButton: React.FC<StudioButtonProps> = ({
  variant = 'ghost',
  size = 'md',
  className = '',
  type = 'button',
  ...props
}) => {
  const classes = [
    'ex-btn',
    variant === 'primary' ? 'ex-btn-primary' : '',
    variant === 'secondary' ? 'ex-btn-secondary' : '',
    variant === 'danger' ? 'ex-btn-danger' : '',
    size === 'sm' ? 'ex-btn-sm' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');
  return <button type={type} className={classes} {...props} />;
};

/* ── 2. StudioPill / StudioBadge ──────────────────────────────────────────── */
export interface StudioPillProps {
  tone?: 'neutral' | 'info' | 'success' | 'warning' | 'danger';
  children?: React.ReactNode;
  title?: string;
}

export const StudioPill: React.FC<StudioPillProps> = ({ tone = 'neutral', children, title }) => {
  const toneCls =
    tone === 'info'
      ? 'ex-pill-info'
      : tone === 'success'
        ? 'ex-pill-success'
        : tone === 'warning'
          ? 'ex-pill-warning'
          : tone === 'danger'
            ? 'ex-pill-danger'
            : '';
  return (
    <span className={`ex-pill ${toneCls}`.trim()} title={title}>
      {children}
    </span>
  );
};

export const StudioBadge = StudioPill;

/* ── 3. StudioInput & StudioTextarea ──────────────────────────────────────── */
export const StudioInput = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className = '', ...props }, ref) => (
    <input ref={ref} className={`ex-input ${className}`.trim()} {...props} />
  )
);
StudioInput.displayName = 'StudioInput';

export const StudioTextarea: React.FC<React.TextareaHTMLAttributes<HTMLTextAreaElement>> = ({
  className = '',
  ...props
}) => <textarea className={`ex-textarea ${className}`.trim()} {...props} />;

/* ── 4. StudioDropdown (Custom Styled Popover — replaces native <select>) ── */
export interface StudioDropdownOption<T extends string | number = string> {
  value: T;
  label: string;
  description?: string;
  badge?: string;
}

export interface StudioDropdownProps<T extends string | number = string> {
  value: T;
  options: StudioDropdownOption<T>[];
  onChange: (value: T) => void;
  ariaLabel?: string;
  placeholder?: string;
  tone?: 'default' | 'accent';
  compact?: boolean;
  align?: 'left' | 'right';
  placement?: 'bottom' | 'top';
  className?: string;
  menuWidth?: number;
}

export function StudioDropdown<T extends string | number = string>({
  value,
  options,
  onChange,
  ariaLabel,
  placeholder = 'Select…',
  tone = 'default',
  compact = false,
  align = 'left',
  placement = 'bottom',
  className = '',
  menuWidth,
}: StudioDropdownProps<T>) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const activeOpt = options.find((o) => o.value === value);

  return (
    <div ref={rootRef} className={`ex-dropdown ${className}`.trim()}>
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        data-open={open ? 'true' : 'false'}
        data-tone={tone}
        className={`ex-dropdown-trigger ${compact ? 'is-compact' : ''}`.trim()}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="ex-dropdown-label">{activeOpt ? activeOpt.label : placeholder}</span>
        <svg
          className="ex-dropdown-caret"
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open && (
        <div
          role="listbox"
          className={`ex-dropdown-menu ${align === 'right' ? 'is-right' : ''} ${placement === 'top' ? 'is-top' : ''}`.trim()}
          style={menuWidth ? { minWidth: menuWidth } : undefined}
        >
          {options.map((opt) => {
            const selected = opt.value === value;
            return (
              <button
                key={String(opt.value)}
                type="button"
                role="option"
                aria-selected={selected}
                data-selected={selected ? 'true' : 'false'}
                className="ex-dropdown-item"
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
              >
                <span className="ex-dropdown-item-text">
                  <span className="ex-dropdown-item-label">{opt.label}</span>
                  {opt.description && <span className="ex-dropdown-item-desc">{opt.description}</span>}
                </span>
                <span className="ex-dropdown-item-right">
                  {opt.badge && <span className="ex-dropdown-item-badge">{opt.badge}</span>}
                  {selected && (
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M20 6 9 17l-5-5" />
                    </svg>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* Keep StudioSelect alias backed by StudioDropdown-compatible styles if any native caller exists */
export interface StudioSelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  compact?: boolean;
}

export const StudioSelect: React.FC<StudioSelectProps> = ({
  compact = false,
  className = '',
  ...props
}) => (
  <select className={`ex-select ${compact ? 'ex-select-compact' : ''} ${className}`.trim()} {...props} />
);

/* ── 5. StudioSwitch ──────────────────────────────────────────────────────── */
export interface StudioSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  ariaLabel?: string;
  className?: string;
}

export const StudioSwitch: React.FC<StudioSwitchProps> = ({
  checked,
  onChange,
  label,
  ariaLabel,
  className = '',
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={ariaLabel || label}
    data-checked={checked ? 'true' : 'false'}
    className={`ex-classic-switch ${className}`.trim()}
    onClick={() => onChange(!checked)}
  >
    <span className="ex-switch-track" aria-hidden="true">
      <span className="ex-switch-thumb" />
    </span>
    {label && <span>{label}</span>}
  </button>
);

/* ── 6. StudioCard ────────────────────────────────────────────────────────── */
export interface StudioCardProps extends React.HTMLAttributes<HTMLDivElement> {
  padded?: boolean;
}

export const StudioCard: React.FC<StudioCardProps> = ({
  padded = true,
  className = '',
  ...props
}) => <div className={`ex-card ${padded ? 'is-padded' : ''} ${className}`.trim()} {...props} />;

/* ── 7. StudioSegmented ───────────────────────────────────────────────────── */
export interface StudioSegmentedProps<T extends string> {
  items: { id: T; label: string }[];
  activeId: T;
  onChange: (id: T) => void;
  className?: string;
}

export function StudioSegmented<T extends string>({
  items,
  activeId,
  onChange,
  className = '',
}: StudioSegmentedProps<T>) {
  return (
    <div className={`ex-segmented ${className}`.trim()} role="tablist">
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          role="tab"
          aria-selected={item.id === activeId}
          data-active={item.id === activeId ? 'true' : 'false'}
          className="ex-segmented-item"
          onClick={() => onChange(item.id)}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

/* ── 8. StudioTabs (Underline Tabs) ───────────────────────────────────────── */
export interface StudioTabItem<T extends string> {
  id: T;
  label: string;
  badge?: string | number;
}

export interface StudioTabsProps<T extends string> {
  items: StudioTabItem<T>[];
  activeId: T;
  onChange: (id: T) => void;
  trailing?: React.ReactNode;
}

export function StudioTabs<T extends string>({
  items,
  activeId,
  onChange,
  trailing,
}: StudioTabsProps<T>) {
  return (
    <div className="ex-tabs" role="tablist">
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          role="tab"
          aria-selected={activeId === item.id}
          className="ex-tab"
          data-active={activeId === item.id ? 'true' : 'false'}
          onClick={() => onChange(item.id)}
        >
          <span>{item.label}</span>
          {item.badge !== undefined && <span className="ex-tree-count">{item.badge}</span>}
        </button>
      ))}
      {trailing}
    </div>
  );
}

/* ── 9. StudioEmptyState ──────────────────────────────────────────────────── */
export interface StudioEmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}

export const StudioEmptyState: React.FC<StudioEmptyStateProps> = ({
  icon,
  title,
  description,
  action,
}) => (
  <div className="ex-empty">
    {icon}
    <div className="ex-empty-title">{title}</div>
    {description && <div className="ex-empty-desc">{description}</div>}
    {action}
  </div>
);

/* ── 10. StudioModal ──────────────────────────────────────────────────────── */
export interface StudioModalProps {
  isOpen: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  width?: number;
}

export const StudioModal: React.FC<StudioModalProps> = ({
  isOpen,
  title,
  subtitle,
  onClose,
  children,
  footer,
  width = 560,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;
  return (
    <div className="ex-overlay" onClick={onClose}>
      <div
        className="ex-modal"
        style={{ width: `min(${width}px, 100%)` }}
        role="dialog"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ex-modal-head">
          <div className="ex-modal-title-wrap">
            <span>{title}</span>
            {subtitle && <span className="ex-modal-subtitle">{subtitle}</span>}
          </div>
          <StudioButton size="sm" variant="ghost" onClick={onClose} aria-label="Close dialog">
            Close
          </StudioButton>
        </div>
        <div className="ex-modal-body">{children}</div>
        {footer && <div className="ex-modal-foot">{footer}</div>}
      </div>
    </div>
  );
};

/* ── 11. StudioDrawer (Right Slide-Over) ──────────────────────────────────── */
export interface StudioDrawerProps {
  isOpen: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  width?: number;
}

export const StudioDrawer: React.FC<StudioDrawerProps> = ({
  isOpen,
  title,
  subtitle,
  onClose,
  children,
  footer,
  width = 430,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;
  return (
    <div className="ex-drawer-overlay" onClick={onClose}>
      <aside
        className="ex-drawer"
        style={{ width: `min(${width}px, 100vw)` }}
        role="dialog"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ex-modal-head">
          <div className="ex-modal-title-wrap">
            <span>{title}</span>
            {subtitle && <span className="ex-modal-subtitle">{subtitle}</span>}
          </div>
          <StudioButton size="sm" variant="ghost" onClick={onClose} aria-label={`Close ${title}`}>
            Close
          </StudioButton>
        </div>
        <div className="ex-drawer-body">{children}</div>
        {footer && <div className="ex-drawer-foot">{footer}</div>}
      </aside>
    </div>
  );
};

/* ── 12. StudioRailItem ───────────────────────────────────────────────────── */
export interface StudioRailItemProps {
  active?: boolean;
  label: string;
  badge?: number;
  onClick: () => void;
  children: React.ReactNode;
}

export const StudioRailItem: React.FC<StudioRailItemProps> = ({
  active = false,
  label,
  badge,
  onClick,
  children,
}) => (
  <button
    type="button"
    className="ex-rail-item"
    data-active={active ? 'true' : 'false'}
    aria-label={label}
    title={label}
    onClick={onClick}
  >
    {children}
    {typeof badge === 'number' && badge > 0 && (
      <span className="ex-rail-badge" aria-hidden="true">{badge > 99 ? '99+' : badge}</span>
    )}
  </button>
);

/* ── 13. StudioToast ──────────────────────────────────────────────────────── */
export interface StudioToastProps {
  message: string | null;
  tone?: 'neutral' | 'success' | 'danger';
}

export const StudioToast: React.FC<StudioToastProps> = ({ message, tone = 'neutral' }) => {
  if (!message) return null;
  return (
    <div className={`ex-toast ex-toast-${tone}`.trim()} role="status">
      {message}
    </div>
  );
};

/* ── 14. StudioAccordionSection (VS Code Explorer Sections) ───────────────── */
export interface StudioAccordionSectionProps {
  title: string;
  count?: number;
  defaultOpen?: boolean;
  actions?: React.ReactNode;
  children: React.ReactNode;
}

export const StudioAccordionSection: React.FC<StudioAccordionSectionProps> = ({
  title,
  count,
  defaultOpen = true,
  actions,
  children,
}) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className={`ex-accordion ${open ? 'is-open' : ''}`.trim()}>
      <div className="ex-accordion-head">
        <button
          type="button"
          className="ex-accordion-toggle"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          <svg
            width="11"
            height="11"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{ transform: open ? 'rotate(90deg)' : 'rotate(0deg)', transition: 'transform 140ms ease' }}
            aria-hidden="true"
          >
            <path d="m9 6 6 6-6 6" />
          </svg>
          <span>{title}</span>
          {typeof count === 'number' && <span className="ex-accordion-count">{count}</span>}
        </button>
        {actions && <div className="ex-accordion-actions">{actions}</div>}
      </div>
      {open && <div className="ex-accordion-body">{children}</div>}
    </div>
  );
};

/* ── 15. StudioContextMenu (Viewport-Clamped Custom Right-Click Menu) ─────── */
export interface StudioContextMenuItem {
  id: string;
  label: string;
  shortcut?: string;
  danger?: boolean;
  disabled?: boolean;
  dividerBefore?: boolean;
  onSelect: () => void;
}

export interface StudioContextMenuProps {
  x: number;
  y: number;
  items: StudioContextMenuItem[];
  onClose: () => void;
}

export const StudioContextMenu: React.FC<StudioContextMenuProps> = ({
  x,
  y,
  items,
  onClose,
}) => {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const left = Math.min(Math.max(8, x), Math.max(8, vw - 220));
  const top = Math.min(Math.max(8, y), Math.max(8, vh - Math.max(120, items.length * 32 + 20)));

  return (
    <div
      ref={ref}
      role="menu"
      className="ex-context-menu"
      style={{ left, top }}
    >
      {items.map((item) => (
        <React.Fragment key={item.id}>
          {item.dividerBefore && <div className="ex-context-divider" role="separator" />}
          <button
            type="button"
            role="menuitem"
            disabled={item.disabled}
            className={`ex-context-item ${item.danger ? 'is-danger' : ''}`.trim()}
            onClick={() => {
              item.onSelect();
              onClose();
            }}
          >
            <span>{item.label}</span>
            {item.shortcut && <span className="ex-context-kbd">{item.shortcut}</span>}
          </button>
        </React.Fragment>
      ))}
    </div>
  );
};
