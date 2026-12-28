import { useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { AlertCircle, ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
import { statusTone, titleCase } from '../lib/format';

export function PageHeader({ eyebrow, title, description, actions }) {
  return (
    <header className="page-header">
      <div className="page-header__copy">
        {eyebrow ? <span className="eyebrow">{eyebrow}</span> : null}
        <h1>{title}</h1>
        {description ? <p>{description}</p> : null}
      </div>
      {actions ? <div className="page-header__actions">{actions}</div> : null}
    </header>
  );
}

export function SectionTitle({ title, meta, children }) {
  return (
    <div className="section-title">
      <h2>{title}</h2>
      {meta ? <span>{meta}</span> : null}
      {children}
    </div>
  );
}

export function Stat({ label, value, foot, icon: Icon, tone }) {
  return (
    <div className="stat">
      <div className="stat__label">
        <span>{label}</span>
        {Icon ? <Icon size={15} strokeWidth={1.6} style={{ opacity: 0.55, color: tone }} /> : null}
      </div>
      <div className="stat__value">{value}</div>
      {foot ? <div className="stat__foot">{foot}</div> : null}
    </div>
  );
}

export function StatusBadge({ status, label, plain = false }) {
  return (
    <span className={`badge badge--${plain ? 'plain ' : ''}${statusTone(status)}`}>
      {label || titleCase(status || 'unknown')}
    </span>
  );
}

export function EmptyState({ icon: Icon = AlertCircle, title, description, action }) {
  return (
    <div className="empty">
      <span className="empty__icon">
        <Icon size={19} strokeWidth={1.5} />
      </span>
      <h3>{title}</h3>
      {description ? <p>{description}</p> : null}
      {action}
    </div>
  );
}

export function ErrorState({ error, onRetry }) {
  return (
    <div className="empty">
      <span className="empty__icon">
        <AlertCircle size={19} strokeWidth={1.5} />
      </span>
      <h3>Something interrupted the house</h3>
      <p>{error?.message || 'The records could not be retrieved. Try again in a moment.'}</p>
      {onRetry ? (
        <button type="button" className="btn btn--ghost btn--sm" onClick={onRetry}>
          Try again
        </button>
      ) : null}
    </div>
  );
}

export function LoadingBlock({ lines = 4, height = 14 }) {
  return (
    <div className="stack" style={{ padding: 18 }} aria-busy="true" aria-label="Loading">
      {Array.from({ length: lines }).map((_, index) => (
        <div
          key={index}
          className="skeleton"
          style={{ height, width: `${100 - (index % 3) * 18}%` }}
        />
      ))}
    </div>
  );
}

export function TableSkeleton({ rows = 6, columns = 4 }) {
  return (
    <div className="table-wrap" aria-busy="true">
      <div className="stack" style={{ padding: 18, gap: 12 }}>
        {Array.from({ length: rows }).map((_, row) => (
          <div key={row} className="row" style={{ gap: 16 }}>
            {Array.from({ length: columns }).map((_, col) => (
              <div
                key={col}
                className="skeleton"
                style={{ height: 13, flex: col === 0 ? 2 : 1, opacity: 1 - row * 0.08 }}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function Spinner() {
  return <span className="spinner" aria-label="Working" />;
}

export function Field({ label, hint, error, children, className = '', required = false }) {
  return (
    <label className={`field ${className}`}>
      {label ? (
        <span className="field__label">
          {label} {required ? <b>·</b> : null}
        </span>
      ) : null}
      {children}
      {error ? <span className="field__error">{error}</span> : hint ? <span className="field__hint">{hint}</span> : null}
    </label>
  );
}

export function SearchInput({ value, onChange, placeholder = 'Search the house…', className = '' }) {
  const id = useId();
  return (
    <div className={`searchbox ${className}`}>
      <Search size={14} strokeWidth={1.8} aria-hidden="true" />
      <input
        id={id}
        className="input"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        type="search"
        aria-label={placeholder}
      />
    </div>
  );
}

export function Segmented({ options, value, onChange, label = 'View' }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className={value === option.value ? 'is-active' : ''}
          onClick={() => onChange(option.value)}
          aria-pressed={value === option.value}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Pagination({ meta, page, onPage }) {
  if (!meta || meta.pages <= 1) return null;
  const pages = [];
  const start = Math.max(1, page - 2);
  const end = Math.min(meta.pages, start + 4);
  for (let index = start; index <= end; index += 1) pages.push(index);
  return (
    <div className="pagination">
      <span className="tiny faint">
        Page {page} of {meta.pages} · {meta.total.toLocaleString('en-IN')} records
      </span>
      <div className="pagination__pages">
        <button type="button" className="page-btn" onClick={() => onPage(page - 1)} disabled={page <= 1} aria-label="Previous page">
          <ChevronLeft size={13} />
        </button>
        {pages.map((number) => (
          <button
            key={number}
            type="button"
            className={`page-btn ${number === page ? 'is-active' : ''}`}
            onClick={() => onPage(number)}
            aria-current={number === page ? 'page' : undefined}
          >
            {number}
          </button>
        ))}
        <button type="button" className="page-btn" onClick={() => onPage(page + 1)} disabled={page >= meta.pages} aria-label="Next page">
          <ChevronRight size={13} />
        </button>
      </div>
    </div>
  );
}

export function useEscape(active, onClose) {
  useEffect(() => {
    if (!active) return undefined;
    const handler = (event) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [active, onClose]);
}

export function Modal({ open, onClose, title, description, children, footer, size = '' }) {
  useEscape(open, onClose);
  useEffect(() => {
    if (!open) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);
  if (!open) return null;
  return createPortal(
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <motion.div
        className={`modal ${size}`}
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === 'string' ? title : undefined}
        initial={{ opacity: 0, y: 16, scale: 0.99 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
      >
        <div className="modal__head">
          <div>
            <h2>{title}</h2>
            {description ? <p>{description}</p> : null}
          </div>
          <button type="button" className="icon-button icon-button--bare" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <div className="modal__body">{children}</div>
        {footer ? <div className="modal__foot">{footer}</div> : null}
      </motion.div>
    </div>,
    document.body,
  );
}

export function Drawer({ open, onClose, title, description, children, footer, size = '' }) {
  useEscape(open, onClose);
  useEffect(() => {
    if (!open) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);
  if (!open) return null;
  return createPortal(
    <div
      className="drawer-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <motion.aside
        className={`drawer ${size}`}
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === 'string' ? title : undefined}
        initial={{ x: 40, opacity: 0.5 }}
        animate={{ x: 0, opacity: 1 }}
        transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
      >
        <div className="modal__head">
          <div>
            <h2>{title}</h2>
            {description ? <p>{description}</p> : null}
          </div>
          <button type="button" className="icon-button icon-button--bare" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <div className="modal__body" style={{ flex: 1 }}>{children}</div>
        {footer ? <div className="modal__foot">{footer}</div> : null}
      </motion.aside>
    </div>,
    document.body,
  );
}

export function ConfirmDialog({ open, onClose, onConfirm, title = 'Are you certain?', description, confirmLabel = 'Confirm', busy = false, tone = 'primary' }) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      footer={
        <>
          <button type="button" className="btn btn--quiet" onClick={onClose} disabled={busy}>
            Keep as is
          </button>
          <button type="button" className={`btn btn--${tone}`} onClick={onConfirm} disabled={busy}>
            {busy ? <Spinner /> : null}
            {confirmLabel}
          </button>
        </>
      }
    >
      <p className="small muted" style={{ lineHeight: 1.7 }}>
        This action is recorded in the house audit trail. It cannot be undone from this screen.
      </p>
    </Modal>
  );
}

export function Money({ value, decimals = 0 }) {
  const amount = Number(value || 0) / 100;
  return (
    <span className="mono">
      ₹{amount.toLocaleString('en-IN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}
    </span>
  );
}

export function useDebounced(value, delay = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}
