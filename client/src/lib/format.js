import { format, formatDistanceToNow, isValid, parseISO } from 'date-fns';

export const paise = (value) => Number(value || 0);
export const rupees = (value) => paise(value) / 100;

export function money(value, { decimals = 0, symbol = '₹' } = {}) {
  const amount = rupees(value);
  return `${symbol}${amount.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function compact(value) {
  const amount = rupees(value);
  if (Math.abs(amount) >= 10000000) return `₹${(amount / 10000000).toLocaleString('en-IN', { maximumFractionDigits: 2 })}Cr`;
  if (Math.abs(amount) >= 100000) return `₹${(amount / 100000).toLocaleString('en-IN', { maximumFractionDigits: 2 })}L`;
  if (Math.abs(amount) >= 1000) return `₹${(amount / 1000).toLocaleString('en-IN', { maximumFractionDigits: 1 })}k`;
  return money(value);
}

export function toDate(value) {
  if (!value) return null;
  if (value instanceof Date) return value;
  const parsed = typeof value === 'string' ? parseISO(value) : new Date(value);
  return isValid(parsed) ? parsed : null;
}

export function date(value, pattern = 'dd MMM yyyy') {
  const parsed = toDate(value);
  return parsed ? format(parsed, pattern) : '—';
}

export function dateTime(value) {
  return date(value, 'dd MMM yyyy · h:mm a');
}

export function timeOnly(value) {
  return date(value, 'h:mm a');
}

export function relative(value) {
  const parsed = toDate(value);
  return parsed ? formatDistanceToNow(parsed, { addSuffix: true }) : '—';
}

export function dayLabel(value) {
  const parsed = toDate(value);
  if (!parsed) return '—';
  const today = new Date();
  const same = parsed.toDateString() === today.toDateString();
  if (same) return 'Today';
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);
  if (parsed.toDateString() === tomorrow.toDateString()) return 'Tomorrow';
  return format(parsed, 'EEE, dd MMM');
}

export function initials(name = '') {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
}

export function titleCase(value = '') {
  return String(value)
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function statusTone(status = '') {
  const value = String(status).toLowerCase();
  if (['paid', 'completed', 'ready', 'delivered', 'approved', 'active', 'resellable', 'healthy'].includes(value)) return 'sage';
  if (['partial', 'pending', 'priority', 'scheduled', 'ordered', 'in_progress', 'store_credit'].includes(value)) return 'gold';
  if (['overdue', 'urgent', 'damaged', 'cancelled', 'rejected', 'no_show', 'dispose', 'out'].includes(value)) return 'clay';
  if (['trial', 'alteration', 'cutting', 'stitching', 'fabric_issued', 'quality_check', 'simulated', 'queued'].includes(value)) return 'sky';
  if (['partially_returned', 'returned', 'unpaid', 'inactive'].includes(value)) return 'muted';
  return 'ivory';
}

export function percent(value, total) {
  if (!total) return 0;
  return Math.round((value / total) * 1000) / 10;
}

export function csvDownload(filename, rows, headers) {
  const escape = (cell) => {
    const text = cell === null || cell === undefined ? '' : String(cell);
    return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  const lines = [];
  if (headers) lines.push(headers.map((header) => escape(header.label)).join(','));
  rows.forEach((row) => {
    lines.push((headers ? headers.map((header) => row[header.key]) : row).map(escape).join(','));
  });
  const blob = new Blob([`\uFEFF${lines.join('\n')}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export const GARMENT_FIELDS = {
  Shirt: [
    ['neck', 'Neck'],
    ['chest', 'Chest'],
    ['waist', 'Waist'],
    ['shoulder', 'Shoulder'],
    ['sleeve', 'Sleeve'],
    ['length', 'Length'],
    ['cuff', 'Cuff'],
  ],
  Blazer: [
    ['chest', 'Chest'],
    ['waist', 'Waist'],
    ['shoulder', 'Shoulder'],
    ['sleeve', 'Sleeve'],
    ['jacketLength', 'Jacket length'],
    ['bicep', 'Bicep'],
    ['backWidth', 'Back width'],
  ],
  Trouser: [
    ['waist', 'Waist'],
    ['hip', 'Hip'],
    ['thigh', 'Thigh'],
    ['knee', 'Knee'],
    ['inseam', 'Inseam'],
    ['outseam', 'Outseam'],
    ['hem', 'Hem'],
  ],
};

export const PRODUCTION_STAGES = [
  { key: 'booked', label: 'Booked' },
  { key: 'fabric_issued', label: 'Fabric issued' },
  { key: 'cutting', label: 'Cutting' },
  { key: 'stitching', label: 'Stitching' },
  { key: 'trial', label: 'Trial' },
  { key: 'alteration', label: 'Alteration' },
  { key: 'quality_check', label: 'Quality check' },
  { key: 'ready', label: 'Ready' },
  { key: 'delivered', label: 'Delivered' },
];

export const STAGE_LABELS = Object.fromEntries(PRODUCTION_STAGES.map((stage) => [stage.key, stage.label]));
