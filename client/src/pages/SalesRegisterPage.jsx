import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search, Eye, Ban, Download, FileSpreadsheet, FileText } from 'lucide-react';
import toast from 'react-hot-toast';
import { api, getApiError, downloadFileFromApi } from '../services/api';
import { formatINR, formatDate, toQueryString } from '../utils/format';
import { PageHeader, StatusBadge, LoadingState, EmptyState, Pagination, Modal, ConfirmDialog } from '../components/UI';

export default function SalesRegisterPage() {
  const [rows, setRows] = useState([]);
  const [summary, setSummary] = useState(null);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);

  const [companies, setCompanies] = useState([]);
  const [filters, setFilters] = useState({
    search: '', company: '', billingStatus: '', paymentStatus: '', fromDate: '', toDate: '', page: 1,
  });

  const [detail, setDetail] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    api.get('/companies?all=true').then((r) => setCompanies(r.data.data || [])).catch(() => {});
  }, []);

  const loadRows = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get(`/sales${toQueryString({ ...filters, limit: 25 })}`);
      setRows(res.data.data || []);
      setSummary(res.data.summary || null);
      setPagination(res.data.pagination || null);
    } catch (err) {
      toast.error(getApiError(err));
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    loadRows();
  }, [loadRows]);

  const openDetail = async (id) => {
    try {
      const res = await api.get(`/sales/${id}`);
      setDetail(res.data.data);
    } catch (err) {
      toast.error(getApiError(err));
    }
  };

  const handleCancel = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    try {
      await api.post(`/sales/${cancelTarget._id}/cancel`, { reason: 'Cancelled from Sales Register' });
      toast.success('Sales challan cancelled safely.');
      setCancelTarget(null);
      loadRows();
    } catch (err) {
      toast.error(getApiError(err));
    } finally {
      setCancelling(false);
    }
  };

  const handleExport = async (format) => {
    try {
      await downloadFileFromApi(
        `/sales/export${toQueryString({ ...filters, format })}`,
        `sales_register_${new Date().toISOString().slice(0, 10)}.${format}`
      );
      toast.success(`Exported ${format.toUpperCase()}`);
    } catch (err) {
      toast.error(getApiError(err));
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Sales Challan Register"
        subtitle="Track all daily material supply challans, vehicle numbers, billing & payment status, and linked purchases."
        actions={
          <>
            <button type="button" onClick={() => handleExport('csv')} className="btn-secondary text-xs">
              <FileSpreadsheet className="w-4 h-4 text-emerald-600" /> CSV
            </button>
            <button type="button" onClick={() => handleExport('pdf')} className="btn-secondary text-xs">
              <FileText className="w-4 h-4 text-red-600" /> PDF
            </button>
            <Link to="/sales/new" className="btn-primary text-xs">
              <Plus className="w-4 h-4" /> New Sales Entry
            </Link>
          </>
        }
      />

      {summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="card p-3"><div className="text-[11px] uppercase font-semibold text-slate-500">Total Sales</div><div className="text-lg font-bold text-[#0F2C59] tabular-nums">{formatINR(summary.totalSales)}</div></div>
          <div className="card p-3"><div className="text-[11px] uppercase font-semibold text-slate-500">Taxable Value</div><div className="text-lg font-bold text-[#0F172A] tabular-nums">{formatINR(summary.totalTaxable)}</div></div>
          <div className="card p-3"><div className="text-[11px] uppercase font-semibold text-slate-500">Total GST</div><div className="text-lg font-bold text-[#0F172A] tabular-nums">{formatINR(summary.totalGst)}</div></div>
          <div className="card p-3"><div className="text-[11px] uppercase font-semibold text-slate-500">Gross Margin</div><div className="text-lg font-bold text-emerald-700 tabular-nums">{formatINR(summary.totalMargin)}</div></div>
        </div>
      )}

      <div className="card overflow-hidden">
        <div className="p-3 border-b border-slate-200 bg-slate-50/70 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2">
          <div className="relative lg:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search challan, vehicle, invoice..."
              value={filters.search}
              onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value, page: 1 }))}
              className="input-field pl-9 text-xs"
            />
          </div>
          <select value={filters.company} onChange={(e) => setFilters((f) => ({ ...f, company: e.target.value, page: 1 }))} className="input-field text-xs">
            <option value="">All Companies</option>
            {companies.map((c) => <option key={c._id} value={c._id}>{c.companyName}</option>)}
          </select>
          <select value={filters.billingStatus} onChange={(e) => setFilters((f) => ({ ...f, billingStatus: e.target.value, page: 1 }))} className="input-field text-xs">
            <option value="">All Billing</option>
            <option value="unbilled">Unbilled</option>
            <option value="billed">Billed</option>
          </select>
          <input type="date" value={filters.fromDate} onChange={(e) => setFilters((f) => ({ ...f, fromDate: e.target.value, page: 1 }))} className="input-field text-xs" />
          <input type="date" value={filters.toDate} onChange={(e) => setFilters((f) => ({ ...f, toDate: e.target.value, page: 1 }))} className="input-field text-xs" />
        </div>

        {loading ? (
          <LoadingState />
        ) : rows.length === 0 ? (
          <EmptyState title="No sales challans found" action={<Link to="/sales/new" className="btn-primary text-xs"><Plus className="w-4 h-4" />Create First Sale</Link>} />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr>
                    <th className="th-cell">Date</th>
                    <th className="th-cell">Challan No</th>
                    <th className="th-cell">Company</th>
                    <th className="th-cell">Project</th>
                    <th className="th-cell">Supplier</th>
                    <th className="th-cell">Material</th>
                    <th className="th-cell">Vehicle</th>
                    <th className="th-cell text-right">Qty</th>
                    <th className="th-cell text-right">Total</th>
                    <th className="th-cell">Billing</th>
                    <th className="th-cell">Payment</th>
                    <th className="th-cell text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r._id} className="hover:bg-slate-50">
                      <td className="td-cell text-xs">{formatDate(r.date)}</td>
                      <td className="td-cell text-xs font-semibold text-[#0F2C59]">{r.challanNumber}</td>
                      <td className="td-cell text-xs max-w-[160px] truncate">{r.company?.companyName || '-'}</td>
                      <td className="td-cell text-xs max-w-[130px] truncate">{r.project?.projectName || r.projectNameManual || '-'}</td>
                      <td className="td-cell text-xs max-w-[130px] truncate">{(r.suppliers || []).map((s) => s.supplierName).join(', ') || '-'}</td>
                      <td className="td-cell text-xs max-w-[140px] truncate">{(r.materials || []).map((m) => m.materialName).join(', ') || '-'}</td>
                      <td className="td-cell text-xs font-mono">{r.vehicleNumber}</td>
                      <td className="td-cell text-xs text-right tabular-nums">{Number(r.totalQuantity || 0).toFixed(2)}</td>
                      <td className="td-cell text-xs text-right font-bold tabular-nums">{formatINR(r.finalAmount)}</td>
                      <td className="td-cell"><StatusBadge value={r.billingStatus} /></td>
                      <td className="td-cell"><StatusBadge value={r.paymentStatus} /></td>
                      <td className="td-cell text-right">
                        <div className="inline-flex items-center gap-1">
                          <button type="button" onClick={() => openDetail(r._id)} className="p-1.5 rounded text-slate-600 hover:bg-slate-200 hover:text-[#0F2C59]" title="View Details">
                            <Eye className="w-4 h-4" />
                          </button>
                          {r.status === 'active' && r.billingStatus === 'unbilled' && (
                            <button type="button" onClick={() => setCancelTarget(r)} className="p-1.5 rounded text-slate-500 hover:bg-red-50 hover:text-red-600" title="Cancel Challan">
                              <Ban className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination pagination={pagination} onPageChange={(page) => setFilters((f) => ({ ...f, page }))} />
          </>
        )}
      </div>

      {/* Challan Detail Modal */}
      <Modal
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={`Sales Challan: ${detail?.challanNumber || ''}`}
        subtitle={`Date: ${formatDate(detail?.date)} • Vehicle: ${detail?.vehicleNumber}`}
        size="xl"
      >
        {detail && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-slate-50 p-3 rounded-lg border border-slate-200">
              <div><div className="text-slate-500">Company</div><div className="font-semibold">{detail.company?.companyName}</div></div>
              <div><div className="text-slate-500">Project</div><div className="font-semibold">{detail.project?.projectName || detail.projectNameManual || '-'}</div></div>
              <div><div className="text-slate-500">Billing Status</div><StatusBadge value={detail.billingStatus} /> {detail.invoiceNumber && <span className="ml-1 font-mono text-[10px]">{detail.invoiceNumber}</span>}</div>
              <div><div className="text-slate-500">Payment Status</div><StatusBadge value={detail.paymentStatus} /></div>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-xs">
                <thead>
                  <tr>
                    <th className="th-cell">Material</th>
                    <th className="th-cell">Supplier</th>
                    <th className="th-cell text-right">Buy Qty/Rate</th>
                    <th className="th-cell text-right">Buy Total</th>
                    <th className="th-cell text-right">Sale Qty/Rate</th>
                    <th className="th-cell text-right">Sale Total</th>
                    <th className="th-cell text-right">Margin</th>
                    <th className="th-cell">Linked Purchase</th>
                  </tr>
                </thead>
                <tbody>
                  {(detail.items || []).map((it) => (
                    <tr key={it._id}>
                      <td className="td-cell font-medium">{it.material?.materialName}</td>
                      <td className="td-cell">{it.supplier?.supplierName || '-'}</td>
                      <td className="td-cell text-right tabular-nums">{it.purchaseQuantity} @ ₹{it.purchaseRate}</td>
                      <td className="td-cell text-right tabular-nums">{formatINR(it.purchaseTotal)}</td>
                      <td className="td-cell text-right tabular-nums">{it.salesQuantity} @ ₹{it.sellingRate}</td>
                      <td className="td-cell text-right font-semibold tabular-nums">{formatINR(it.salesTotal)}</td>
                      <td className="td-cell text-right text-emerald-700 font-semibold tabular-nums">{formatINR(it.grossMargin)}</td>
                      <td className="td-cell text-xs font-mono text-[#0F2C59]">
                        {it.linkedPurchaseChallan?.challanNumber || (it.purchaseLinkMode === 'none' ? 'None' : '-')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="card p-3"><div className="text-slate-500">Taxable Sales</div><div className="text-sm font-bold">{formatINR(detail.taxableAmount)}</div></div>
              <div className="card p-3"><div className="text-slate-500">GST ({detail.taxType})</div><div className="text-sm font-bold">{formatINR(detail.gstAmount)}</div></div>
              <div className="card p-3"><div className="text-slate-500">Final Sales Total</div><div className="text-sm font-bold text-[#0F2C59]">{formatINR(detail.finalAmount)}</div></div>
              <div className="card p-3"><div className="text-slate-500">Gross Margin</div><div className="text-sm font-bold text-emerald-700">{formatINR(detail.grossMargin)}</div></div>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        onConfirm={handleCancel}
        loading={cancelling}
        title="Cancel Sales Challan"
        message={`Cancel Sales Challan "${cancelTarget?.challanNumber}"? Any auto-linked purchase challan will also be safely cancelled and existing purchase allocations will be released. No financial record is deleted.`}
        confirmText="Cancel Challan"
      />
    </div>
  );
}
