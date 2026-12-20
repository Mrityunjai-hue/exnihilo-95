/**
 * ui.tsx — ExNihilo Studio Reusable Design System Primitives
 *
 * Strict component kit consumed by ModernStudioShell and future Studio panels.
 * Every color, radius, spacing, and transition resolves from `src/styles/studio.css` tokens.
 */

'use client';

import React, { useEffect } from 'react';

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

export interface StudioPillProps {
  tone?: 'neutral' | 'info' | 'success' | 'danger';
  children?: React.ReactNode;
  title?: string;
}

export const StudioPill: React.FC<StudioPillProps> = ({ tone = 'neutral', children, title }) => {
  const toneCls =
    tone === 'info' ? 'ex-pill-info' : tone === 'success' ? 'ex-pill-success' : tone === 'danger' ? 'ex-pill-danger' : '';
  return (
    <span className={`ex-pill ${toneCls}`.trim()} title={title}>
      {children}
    </span>
  );
};

export const StudioInput: React.FC<React.InputHTMLAttributes<HTMLInputElement>> = ({
  className = '',
  ...props
}) => <input className={`ex-input ${className}`.trim()} {...props} />;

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

export interface StudioModalProps {
  isOpen: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  width?: number;
}

export const StudioModal: React.FC<StudioModalProps> = ({
  isOpen,
  title,
  onClose,
  children,
  width = 520,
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
          <span>{title}</span>
          <StudioButton size="sm" variant="ghost" onClick={onClose} aria-label="Close dialog">
            Close
          </StudioButton>
        </div>
        <div className="ex-modal-body">{children}</div>
      </div>
    </div>
  );
};
