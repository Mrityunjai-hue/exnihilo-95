/**
 * ui.tsx — ExNihilo Studio Complete Design System Component Kit
 *
 * Every Studio screen, dropdown, modal, drawer, switch, table, and navigation control
 * composes strictly from these primitives and `src/styles/studio.css` tokens.
 * Zero native browser <select> popups. Zero .win95-* chrome bleed.
 */

'use client';

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

/* ── 0. Motion & Keyboard Ergonomics Helpers ──────────────────────────────── */
export type PresenceState = 'open' | 'exiting';

/** Keeps overlays mounted briefly during exit so close transitions are symmetric & interruptible. */
export function usePresence(isOpen: boolean, exitMs: number): { mounted: boolean; state: PresenceState } {
  const [mounted, setMounted] = useState(isOpen);
  const [state, setState] = useState<PresenceState>(isOpen ? 'open' : 'exiting');

  useEffect(() => {
    if (isOpen) {
      setMounted(true);
      const raf = typeof window !== 'undefined' && window.requestAnimationFrame
        ? window.requestAnimationFrame(() => setState('open'))
        : null;
      if (raf === null) setState('open');
      return () => {
        if (raf !== null) window.cancelAnimationFrame(raf);
      };
    }
    setState('exiting');
    const t = window.setTimeout(() => setMounted(false), exitMs);
    return () => window.clearTimeout(t);
  }, [isOpen, exitMs]);

  return { mounted, state };
}

/** Circular roving focus index that skips disabled items. */
export function nextActiveIndex(
  current: number,
  length: number,
  delta: number,
  isDisabled?: (idx: number) => boolean
): number {
  if (length <= 0) return -1;
  let idx = current;
  for (let step = 0; step < length; step++) {
    idx = (idx + delta + length) % length;
    if (!isDisabled || !isDisabled(idx)) return idx;
  }
  return current;
}

/** Prefix typeahead lookup starting just after the current index. */
export function findTypeaheadIndex(labels: string[], startIdx: number, prefix: string): number {
  const needle = prefix.trim().toLowerCase();
  if (!needle || labels.length === 0) return -1;
  for (let offset = 1; offset <= labels.length; offset++) {
    const idx = (startIdx + offset + labels.length) % labels.length;
    if (labels[idx]?.toLowerCase().startsWith(needle)) return idx;
  }
  return -1;
}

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
  const [activeIdx, setActiveIdx] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const typeBufRef = useRef<{ str: string; timer: number | null }>({ str: '', timer: null });
  const { mounted, state } = usePresence(open, 150);

  const closeAndFocus = useCallback((restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const selIdx = Math.max(0, options.findIndex((o) => o.value === value));
    setActiveIdx(selIdx);
    const onDocClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeAndFocus(true);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, options, value, closeAndFocus]);

  useEffect(() => {
    if (!open) return;
    itemRefs.current[activeIdx]?.scrollIntoView?.({ block: 'nearest' });
  }, [open, activeIdx]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (options.length === 0) return;
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((i) => nextActiveIndex(i, options.length, 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((i) => nextActiveIndex(i, options.length, -1));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setActiveIdx(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setActiveIdx(options.length - 1);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const chosen = options[activeIdx];
      if (chosen) onChange(chosen.value);
      closeAndFocus(true);
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (typeBufRef.current.timer !== null) window.clearTimeout(typeBufRef.current.timer);
      const nextStr = `${typeBufRef.current.str}${e.key}`;
      typeBufRef.current.str = nextStr;
      typeBufRef.current.timer = window.setTimeout(() => { typeBufRef.current.str = ''; }, 500);
      const match = findTypeaheadIndex(options.map((o) => o.label), activeIdx, nextStr);
      if (match >= 0) setActiveIdx(match);
    }
  };

  const activeOpt = options.find((o) => o.value === value);

  return (
    <div ref={rootRef} className={`ex-dropdown ${className}`.trim()} onKeyDown={handleKeyDown}>
      <button
        ref={triggerRef}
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

      {mounted && (
        <div
          role="listbox"
          data-state={state}
          className={`ex-dropdown-menu ${align === 'right' ? 'is-right' : ''} ${placement === 'top' ? 'is-top' : ''}`.trim()}
          style={menuWidth ? { minWidth: menuWidth } : undefined}
        >
          {options.map((opt, idx) => {
            const selected = opt.value === value;
            return (
              <button
                key={String(opt.value)}
                ref={(el) => { itemRefs.current[idx] = el; }}
                type="button"
                role="option"
                aria-selected={selected}
                data-selected={selected ? 'true' : 'false'}
                data-highlighted={idx === activeIdx ? 'true' : 'false'}
                className="ex-dropdown-item"
                onMouseEnter={() => setActiveIdx(idx)}
                onClick={() => {
                  onChange(opt.value);
                  closeAndFocus(true);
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
  const trackRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [ind, setInd] = useState<{ x: number; w: number; ready: boolean }>({ x: 0, w: 0, ready: false });

  useLayoutEffect(() => {
    const measure = () => {
      const btn = btnRefs.current[activeId];
      if (!btn) return;
      setInd({ x: btn.offsetLeft, w: btn.offsetWidth, ready: true });
    };
    measure();
    if (typeof ResizeObserver === 'undefined' || !trackRef.current) return;
    const ro = new ResizeObserver(measure);
    ro.observe(trackRef.current);
    return () => ro.disconnect();
  }, [activeId, items]);

  return (
    <div ref={trackRef} className={`ex-segmented ${className}`.trim()} role="tablist">
      {ind.ready && (
        <span
          aria-hidden="true"
          className="ex-seg-indicator"
          style={{ width: `${ind.w}px`, transform: `translateX(${ind.x}px)` }}
        />
      )}
      {items.map((item) => (
        <button
          key={item.id}
          ref={(el) => { btnRefs.current[item.id] = el; }}
          type="button"
          role="tab"
          aria-selected={item.id === activeId}
          data-active={item.id === activeId ? 'true' : 'false'}
          className={`ex-segmented-item ${ind.ready ? 'has-slider' : ''}`.trim()}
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
  const trackRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [ind, setInd] = useState<{ x: number; w: number; ready: boolean }>({ x: 0, w: 0, ready: false });

  useLayoutEffect(() => {
    const measure = () => {
      const btn = btnRefs.current[activeId];
      if (!btn) return;
      setInd({ x: btn.offsetLeft, w: btn.offsetWidth, ready: true });
    };
    measure();
    if (typeof ResizeObserver === 'undefined' || !trackRef.current) return;
    const ro = new ResizeObserver(measure);
    ro.observe(trackRef.current);
    return () => ro.disconnect();
  }, [activeId, items]);

  return (
    <div ref={trackRef} className="ex-tabs" role="tablist">
      {items.map((item) => (
        <button
          key={item.id}
          ref={(el) => { btnRefs.current[item.id] = el; }}
          type="button"
          role="tab"
          aria-selected={activeId === item.id}
          className={`ex-tab ${ind.ready ? 'has-slider' : ''}`.trim()}
          data-active={activeId === item.id ? 'true' : 'false'}
          onClick={() => onChange(item.id)}
        >
          <span>{item.label}</span>
          {item.badge !== undefined && <span className="ex-tree-count">{item.badge}</span>}
        </button>
      ))}
      {ind.ready && (
        <span
          aria-hidden="true"
          className="ex-tab-indicator"
          style={{ width: `${ind.w}px`, transform: `translateX(${ind.x}px)` }}
        />
      )}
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
  children?: React.ReactNode;
  footer?: React.ReactNode;
  width?: number;
  instant?: boolean;
}

export const StudioModal: React.FC<StudioModalProps> = ({
  isOpen,
  title,
  subtitle,
  onClose,
  children,
  footer,
  width = 560,
  instant = false,
}) => {
  const { mounted, state } = usePresence(isOpen, instant ? 0 : 180);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (instant ? !isOpen : !mounted) return null;
  return (
    <div
      className={`ex-overlay ${instant ? 'is-instant' : ''}`.trim()}
      data-state={instant ? 'open' : state}
      onClick={onClose}
    >
      <div
        className={`ex-modal ${instant ? 'is-instant' : ''}`.trim()}
        data-state={instant ? 'open' : state}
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
  const { mounted, state } = usePresence(isOpen, 220);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!mounted) return null;
  return (
    <div className="ex-drawer-overlay" data-state={state} onClick={onClose}>
      <aside
        className="ex-drawer"
        data-state={state}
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
  const [lastMsg, setLastMsg] = useState<string>(message ?? '');
  const [lastTone, setLastTone] = useState<'neutral' | 'success' | 'danger'>(tone);
  const { mounted, state } = usePresence(Boolean(message), 190);

  useEffect(() => {
    if (message) {
      setLastMsg(message);
      setLastTone(tone);
    }
  }, [message, tone]);

  if (!mounted || !lastMsg) return null;
  return (
    <div className={`ex-toast ex-toast-${lastTone}`.trim()} data-state={state} role="status">
      {lastMsg}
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
            className="ex-accordion-caret"
            aria-hidden="true"
          >
            <path d="m9 6 6 6-6 6" />
          </svg>
          <span>{title}</span>
          {typeof count === 'number' && <span className="ex-accordion-count">{count}</span>}
        </button>
        {actions && <div className="ex-accordion-actions">{actions}</div>}
      </div>
      <div className="ex-accordion-collapse" data-open={open ? 'true' : 'false'} aria-hidden={!open}>
        <div className="ex-accordion-body">{children}</div>
      </div>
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
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const firstEnabled = Math.max(0, items.findIndex((i) => !i.disabled));
  const [activeIdx, setActiveIdx] = useState(firstEnabled);

  useEffect(() => {
    itemRefs.current[activeIdx]?.scrollIntoView?.({ block: 'nearest' });
  }, [activeIdx]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIdx((i) => nextActiveIndex(i, items.length, 1, (k) => Boolean(items[k]?.disabled)));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIdx((i) => nextActiveIndex(i, items.length, -1, (k) => Boolean(items[k]?.disabled)));
      } else if (e.key === 'Home') {
        e.preventDefault();
        setActiveIdx(nextActiveIndex(-1, items.length, 1, (k) => Boolean(items[k]?.disabled)));
      } else if (e.key === 'End') {
        e.preventDefault();
        setActiveIdx(nextActiveIndex(0, items.length, -1, (k) => Boolean(items[k]?.disabled)));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const chosen = items[activeIdx];
        if (chosen && !chosen.disabled) {
          chosen.onSelect();
          onClose();
        }
      }
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose, items, activeIdx]);

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const estH = Math.max(120, items.length * 32 + 20);
  const flipX = x > vw - 224;
  const flipY = y > vh - estH;
  const left = Math.min(Math.max(8, x), Math.max(8, vw - 220));
  const top = Math.min(Math.max(8, y), Math.max(8, vh - estH));
  const origin = `${flipY ? 'bottom' : 'top'} ${flipX ? 'right' : 'left'}`;

  return (
    <div
      ref={ref}
      role="menu"
      className="ex-context-menu"
      data-origin={origin}
      style={{ left, top, transformOrigin: origin }}
    >
      {items.map((item, idx) => (
        <React.Fragment key={item.id}>
          {item.dividerBefore && <div className="ex-context-divider" role="separator" />}
          <button
            ref={(el) => { itemRefs.current[idx] = el; }}
            type="button"
            role="menuitem"
            disabled={item.disabled}
            data-highlighted={idx === activeIdx ? 'true' : 'false'}
            className={`ex-context-item ${item.danger ? 'is-danger' : ''}`.trim()}
            onMouseEnter={() => { if (!item.disabled) setActiveIdx(idx); }}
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
