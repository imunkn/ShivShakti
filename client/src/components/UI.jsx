import { X, AlertTriangle, Inbox, Loader2 } from 'lucide-react';

export function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5 no-print">
      <div>
        <h1 className="text-xl font-bold text-[#0F172A] tracking-tight">{title}</h1>
        {subtitle && <p className="text-xs text-[#64748B] mt-0.5">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({ label, value, sub, icon: Icon, accent = 'navy', trend }) {
  const accentStyles = {
    navy: 'bg-[#0F2C59]/10 text-[#0F2C59]',
    orange: 'bg-[#F26419]/10 text-[#F26419]',
    green: 'bg-emerald-50 text-emerald-700',
    red: 'bg-red-50 text-red-700',
    slate: 'bg-slate-100 text-slate-600',
    blue: 'bg-sky-50 text-sky-700',
  };

  return (
    <div className="card p-4 flex items-start justify-between gap-3 hover:border-slate-300 transition-colors">
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] truncate">{label}</p>
        <p className="text-xl font-bold text-[#0F172A] mt-1 tabular-nums truncate">{value}</p>
        {(sub || trend) && (
          <p className="text-xs text-[#64748B] mt-1 truncate">
            {trend && <span className="font-semibold text-[#0F2C59] mr-1">{trend}</span>}
            {sub}
          </p>
        )}
      </div>
      {Icon && (
        <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${accentStyles[accent] || accentStyles.navy}`}>
          <Icon className="w-5 h-5" />
        </div>
      )}
    </div>
  );
}

const BADGE_MAP = {
  paid: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  billed: 'bg-blue-50 text-blue-700 border-blue-200',
  active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  completed: 'bg-blue-50 text-blue-700 border-blue-200',
  partial: 'bg-amber-50 text-amber-700 border-amber-200',
  unpaid: 'bg-slate-100 text-slate-700 border-slate-200',
  unbilled: 'bg-orange-50 text-[#F26419] border-orange-200',
  overdue: 'bg-red-50 text-red-700 border-red-200',
  cancelled: 'bg-red-50 text-red-600 border-red-200',
  inactive: 'bg-slate-100 text-slate-500 border-slate-200',
  on_hold: 'bg-amber-50 text-amber-700 border-amber-200',
  linked_sales: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  independent: 'bg-slate-100 text-slate-700 border-slate-200',
  receive: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  make: 'bg-orange-50 text-[#F26419] border-orange-200',
  actual_linked: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  weighted_average: 'bg-amber-50 text-amber-700 border-amber-200',
  estimated: 'bg-slate-100 text-slate-700 border-slate-200',
};

export function StatusBadge({ value, label }) {
  const key = String(value || '').toLowerCase();
  const display = label || String(value || '-').replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${BADGE_MAP[key] || 'bg-slate-100 text-slate-700 border-slate-200'}`}>
      {display}
    </span>
  );
}

export function LoadingState({ message = 'Loading data...' }) {
  return (
    <div className="flex flex-col items-center justify-center py-14 text-[#64748B]">
      <Loader2 className="w-7 h-7 animate-spin text-[#0F2C59] mb-2" />
      <p className="text-sm">{message}</p>
    </div>
  );
}

export function EmptyState({ title = 'No records found', message = 'Try adjusting your filters or create a new entry.', action }) {
  return (
    <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
      <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 mb-3">
        <Inbox className="w-6 h-6" />
      </div>
      <h3 className="text-sm font-semibold text-[#0F172A]">{title}</h3>
      <p className="text-xs text-[#64748B] mt-1 max-w-md">{message}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Modal({ open, onClose, title, subtitle, size = 'lg', children, footer }) {
  if (!open) return null;
  const maxW = {
    sm: 'max-w-md',
    md: 'max-w-xl',
    lg: 'max-w-3xl',
    xl: 'max-w-5xl',
    full: 'max-w-7xl',
  }[size] || 'max-w-3xl';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/50 backdrop-blur-[1px]">
      <div className={`bg-white rounded-xl shadow-2xl border border-slate-200 w-full ${maxW} max-h-[92vh] flex flex-col`}>
        <div className="flex items-start justify-between px-5 py-3.5 border-b border-slate-200 bg-[#0F2C59] text-white rounded-t-xl">
          <div>
            <h2 className="text-base font-semibold">{title}</h2>
            {subtitle && <p className="text-xs text-slate-300 mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="overflow-y-auto p-5 flex-1">{children}</div>
        {footer && (
          <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 rounded-b-xl flex items-center justify-end gap-2">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export function ConfirmDialog({ open, onClose, onConfirm, title = 'Confirm Action', message, confirmText = 'Confirm', loading = false, danger = true }) {
  if (!open) return null;
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <button type="button" onClick={onClose} className="btn-secondary" disabled={loading}>
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={danger ? 'btn-danger' : 'btn-primary'}
            disabled={loading}
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            {confirmText}
          </button>
        </>
      }
    >
      <div className="flex items-start gap-3">
        <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${danger ? 'bg-red-100 text-red-600' : 'bg-amber-100 text-amber-600'}`}>
          <AlertTriangle className="w-5 h-5" />
        </div>
        <p className="text-sm text-slate-700 leading-relaxed pt-1">{message}</p>
      </div>
    </Modal>
  );
}

export function Pagination({ pagination, onPageChange }) {
  if (!pagination || pagination.pages <= 1) return null;
  const { page, pages, total, limit } = pagination;
  const start = (page - 1) * limit + 1;
  const end = Math.min(total, page * limit);
  return (
    <div className="flex items-center justify-between px-4 py-3 border-t border-slate-200 bg-slate-50/70 text-xs text-slate-600 no-print">
      <span>
        Showing <strong>{start}</strong>–<strong>{end}</strong> of <strong>{total}</strong> records
      </span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          Prev
        </button>
        <span className="px-2 font-medium text-[#0F2C59]">
          Page {page} / {pages}
        </span>
        <button
          type="button"
          className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40"
          disabled={page >= pages}
          onClick={() => onPageChange(page + 1)}
        >
          Next
        </button>
      </div>
    </div>
  );
}
