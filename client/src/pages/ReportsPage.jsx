import { useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FileSpreadsheet, FileText, Printer, Play, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { api, cachedGet, getApiError, downloadFileFromApi } from '../services/api';
import { toQueryString } from '../utils/format';
import { PageHeader, LoadingState, EmptyState } from '../components/UI';

const REPORT_LIST = [
  { key: 'daily-sales', label: '1. Daily Sales' },
  { key: 'monthly-sales', label: '2. Monthly Sales' },
  { key: 'daily-purchase', label: '3. Daily Purchase' },
  { key: 'monthly-purchase', label: '4. Monthly Purchase' },
  { key: 'company-ledger', label: '5. Company Ledger', needsCompany: true },
  { key: 'supplier-ledger', label: '6. Supplier Ledger', needsSupplier: true },
  { key: 'material-wise', label: '7. Material-wise Report' },
  { key: 'project-wise', label: '8. Project-wise Report' },
  { key: 'vehicle-wise', label: '9. Vehicle-wise Report' },
  { key: 'outstanding-receivables', label: '10. Outstanding Receivables' },
  { key: 'outstanding-payables', label: '11. Outstanding Payables' },
  { key: 'payment-collection', label: '12. Payment Collection' },
  { key: 'payment-made', label: '13. Payment Made' },
  { key: 'gst-summary', label: '14. GST Summary' },
  { key: 'purchase-vs-sales', label: '15. Purchase vs Sales' },
  { key: 'profitability', label: '16. Profitability' },
  { key: 'unbilled-challans', label: '17. Unbilled Challans' },
];

export default function ReportsPage() {
  const [params, setParams] = useSearchParams();
  const [reportType, setReportType] = useState(params.get('type') || 'daily-sales');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [company, setCompany] = useState('');
  const [supplier, setSupplier] = useState('');

  const [companies, setCompanies] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const t = params.get('type');
    if (t && REPORT_LIST.some((r) => r.key === t)) setReportType(t);
  }, [params]);

  useEffect(() => {
    Promise.all([cachedGet('/companies?all=true'), cachedGet('/suppliers?all=true')])
      .then(([c, s]) => {
        setCompanies(c.data.data || []);
        setSuppliers(s.data.data || []);
      })
      .catch(() => {});
  }, []);

  const currentMeta = REPORT_LIST.find((r) => r.key === reportType) || REPORT_LIST[0];

  const runReport = useCallback(async () => {
    if (currentMeta.needsCompany && !company) {
      return toast.error('Please select a company for this report.');
    }
    if (currentMeta.needsSupplier && !supplier) {
      return toast.error('Please select a supplier for this report.');
    }
    setLoading(true);
    try {
      const qs = toQueryString({ fromDate, toDate, company, supplier });
      const res = await api.get(`/reports/${reportType}${qs}`);
      setResult(res.data.data);
    } catch (err) {
      toast.error(getApiError(err));
    } finally {
      setLoading(false);
    }
  }, [reportType, fromDate, toDate, company, supplier, currentMeta]);

  const handleExport = async (format) => {
    if (currentMeta.needsCompany && !company) return toast.error('Please select a company first.');
    if (currentMeta.needsSupplier && !supplier) return toast.error('Please select a supplier first.');
    try {
      const qs = toQueryString({ format, fromDate, toDate, company, supplier });
      await downloadFileFromApi(`/reports/${reportType}/export${qs}`, `${reportType}.${format}`);
      toast.success(`Exported ${format.toUpperCase()}`);
    } catch (err) {
      toast.error(getApiError(err));
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Reports & Exports"
        subtitle="Generate all 17 accounting & operational reports for any custom date range. Export as CSV, PDF, or print."
        actions={
          <>
            <button type="button" onClick={() => handleExport('csv')} className="btn-secondary text-xs">
              <FileSpreadsheet className="w-4 h-4 text-emerald-600" /> Export CSV
            </button>
            <button type="button" onClick={() => handleExport('pdf')} className="btn-secondary text-xs">
              <FileText className="w-4 h-4 text-red-600" /> Export PDF
            </button>
            <button type="button" onClick={() => window.print()} className="btn-secondary text-xs">
              <Printer className="w-4 h-4" /> Print
            </button>
          </>
        }
      />

      <div className="card p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end no-print">
        <div className="lg:col-span-2">
          <label className="label-text">Report Type</label>
          <select
            value={reportType}
            onChange={(e) => {
              setReportType(e.target.value);
              setParams({ type: e.target.value });
              setResult(null);
            }}
            className="input-field font-medium"
          >
            {REPORT_LIST.map((r) => (
              <option key={r.key} value={r.key}>{r.label}</option>
            ))}
          </select>
        </div>

        {currentMeta.needsCompany && (
          <div>
            <label className="label-text">Company *</label>
            <select value={company} onChange={(e) => setCompany(e.target.value)} className="input-field">
              <option value="">Select company...</option>
              {companies.map((c) => <option key={c._id} value={c._id}>{c.companyName}</option>)}
            </select>
          </div>
        )}

        {currentMeta.needsSupplier && (
          <div>
            <label className="label-text">Supplier *</label>
            <select value={supplier} onChange={(e) => setSupplier(e.target.value)} className="input-field">
              <option value="">Select supplier...</option>
              {suppliers.map((s) => <option key={s._id} value={s._id}>{s.supplierName}</option>)}
            </select>
          </div>
        )}

        <div>
          <label className="label-text">From Date</label>
          <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="input-field" />
        </div>
        <div>
          <label className="label-text">To Date</label>
          <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="input-field" />
        </div>
        <button type="button" onClick={runReport} disabled={loading} className="btn-primary py-2">
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
          Generate
        </button>
      </div>

      {loading ? (
        <div className="card"><LoadingState message="Generating report..." /></div>
      ) : !result ? (
        <div className="card">
          <EmptyState
            title="Select filters and click Generate"
            message="Supports any custom date range (e.g., 1 Dec to 15 Dec, financial year, or full history)."
          />
        </div>
      ) : (
        <div className="space-y-4 print-full">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {(result.summaryCards || []).map((card) => (
              <div key={card.label} className="card p-3">
                <div className="text-[11px] font-semibold uppercase text-slate-500">{card.label}</div>
                <div className="text-lg font-bold text-[#0F2C59] tabular-nums">{card.value}</div>
              </div>
            ))}
          </div>

          <div className="card overflow-hidden">
            <div className="px-4 py-2.5 bg-[#0F2C59] text-white flex items-center justify-between">
              <span className="text-xs font-bold tracking-wider">{result.title}</span>
              <span className="text-[11px] text-slate-300">{result.rows.length} row(s)</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr>
                    {(result.columns || []).map((col) => (
                      <th key={col.label} className={`th-cell ${col.align === 'right' ? 'text-right' : ''}`}>
                        {col.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.rows.length === 0 ? (
                    <tr><td colSpan={result.columns.length} className="td-cell text-center text-slate-400 py-8">No records found for this date range.</td></tr>
                  ) : (
                    result.rows.map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-slate-50">
                        {result.columns.map((col) => (
                          <td key={col.label} className={`td-cell ${col.align === 'right' ? 'text-right tabular-nums' : ''}`}>
                            {row[col.key] !== undefined && row[col.key] !== null ? String(row[col.key]) : '-'}
                          </td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
