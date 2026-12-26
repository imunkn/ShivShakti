export const INDIAN_STATES = [
  'Gujarat', 'Maharashtra', 'Rajasthan', 'Madhya Pradesh', 'Delhi', 'Karnataka',
  'Tamil Nadu', 'Uttar Pradesh', 'Haryana', 'Punjab', 'Telangana', 'Andhra Pradesh',
  'West Bengal', 'Bihar', 'Odisha', 'Kerala', 'Goa', 'Chhattisgarh', 'Jharkhand',
  'Assam', 'Uttarakhand', 'Himachal Pradesh', 'Jammu and Kashmir', 'Chandigarh',
  'Dadra and Nagar Haveli and Daman and Diu',
];

export const MATERIAL_UNITS = ['Ton', 'Brass', 'CFT', 'CBM', 'KG', 'Bag', 'Piece', 'Custom'];

export const MATERIAL_CATEGORIES = ['Sand', 'Aggregate', 'Stone Chips', 'Steel', 'Cement', 'Bricks', 'Blocks', 'Other'];

export const GST_RATES = [0, 5, 12, 18, 28];

export const PAYMENT_MODES = [
  { value: 'bank_transfer', label: 'Bank Transfer (NEFT/RTGS/IMPS)' },
  { value: 'upi', label: 'UPI' },
  { value: 'cash', label: 'Cash' },
  { value: 'cheque', label: 'Cheque' },
  { value: 'other', label: 'Other' },
];

export function formatINR(value, decimals = 2) {
  const num = Number(value) || 0;
  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function formatNumber(value, decimals = 2) {
  const num = Number(value) || 0;
  return num.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatDate(dateInput) {
  if (!dateInput) return '-';
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '-';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export function todayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function firstDayOfMonthISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}-01`;
}

export function toQueryString(obj = {}) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined && v !== null && v !== '') {
      params.set(k, String(v));
    }
  }
  const str = params.toString();
  return str ? `?${str}` : '';
}

export function exportRowsToCsv(filename, columns, rows) {
  const escape = (val) => {
    if (val === null || val === undefined) return '';
    let s = String(val);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const header = columns.map((c) => escape(c.label)).join(',');
  const lines = rows.map((r) =>
    columns.map((c) => escape(typeof c.accessor === 'function' ? c.accessor(r) : r[c.key])).join(',')
  );
  const blob = new Blob([`\uFEFF${[header, ...lines].join('\r\n')}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
