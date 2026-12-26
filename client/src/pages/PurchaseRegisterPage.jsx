import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search, Eye, Ban, FileSpreadsheet, FileText } from 'lucide-react';
import toast from 'react-hot-toast';
import { api, getApiError, downloadFileFromApi } from '../services/api';
import { formatINR, formatDate, toQueryString } from '../utils/format';
import { PageHeader, StatusBadge, LoadingState, EmptyState, Pagination, Modal, ConfirmDialog } from '../components/UI';

export default function PurchaseRegisterPage() {
  const [rows, setRows] = useState([]);
  const [summary, setSummary] = useState(null);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);

  const [suppliers, setSuppliers] = useState([]);
  const [filters, setFilters] = useState({
    search: '', supplier: '', sourceType: '', paymentStatus: '', fromDate: '', toDate: '', page: 1,
  });

  const [detail, setDetail] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    api.get('/suppliers?all=true').then((r) => setSuppliers(r.data.data || [])).catch(() => {});
  }, []);

  const loadRows = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get(`/purchases${toQueryString({ ...filters, limit: 25 })}`);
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
      const res = await api.get(`/purchases/${id}`);
      setDetail(res.data.data);
    } catch (err) {
      toast.error(getApiError(err));
    }
  };

  const handleCancel = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    try {
      await api.post(`/purchases/${cancelTarget._id}/cancel`, { reason: 'Cancelled from Purchase Register' });
      toast.success('Purchase challan cancelled safely.');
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
        `/purchases/export${toQueryString({ ...filters, format })}`,
        `purchase_register_${new Date().toISOString().slice(0, 10)}.${format}`
      );
    } catch (err) {
      toast.error(getApiError(err));
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Purchase Challan Register"
        subtitle="View both auto-linked purchases from sales and independent stock purchases."
        actions={
          <>
            <button type="button" onClick={() => handleExport('csv')} className="btn-secondary text-xs">
              <FileSpreadsheet className="w-4 h-4 text-emerald-600" /> CSV
            </button>
            <button type="button" onClick={() => handleExport('pdf')} className="btn-secondary text-xs">
              <FileText className="w-4 h-4 text-red-600" /> PDF
            </button>
            <Link to="/purchases/new" className="btn-primary text-xs">
              <Plus className="w-4 h-4" /> New Purchase
            </Link>
          </>
        }
      />

      {summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="card p-3"><div className="text-[11px] uppercase font-semibold text-slate-500">Total Purchases</div><div className="text-lg font-bold text-[#0F2C59] tabular-nums">{formatINR(summary.totalPurchases)}</div></div>
          <div className="card p-3"><div className="text-[11px] uppercase font-semibold text-slate-500">Taxable Value</div><div className="text-lg font-bold text-[#0F172A] tabular-nums">{formatINR(summary.totalTaxable)}</div></div>
          <div className="card p-3"><div className="text-[11px] uppercase font-semibold text-slate-500">Input GST</div><div className="text-lg font-bold text-[#0F172A] tabular-nums">{formatINR(summary.totalGst)}</div></div>
          <div className="card p-3"><div className="text-[11px] uppercase font-semibold text-slate-500">Outstanding Payable</div><div className="text-lg font-bold text-[#F26419] tabular-nums">{formatINR(summary.totalOutstanding)}</div></div>
        </div>
      )}

      <div className="card overflow-hidden">
        <div className="p-3 border-b border-slate-200 bg-slate-50/70 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2">
          <div className="relative lg:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search purchase no, bill ref, vehicle..."
              value={filters.search}
              onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value, page: 1 }))}
              className="input-field pl-9 text-xs"
            />
          </div>
          <select value={filters.supplier} onChange={(e) => setFilters((f) => ({ ...f, supplier: e.target.value, page: 1 }))} className="input-field text-xs">
            <option value="">All Suppliers</option>
            {suppliers.map((s) => <option key={s._id} value={s._id}>{s.supplierName}</option>)}
          </select>
          <select value={filters.sourceType} onChange={(e) => setFilters((f) => ({ ...f, sourceType: e.target.value, page: 1 }))} className="input-field text-xs">
            <option value="">All Sources</option>
            <option value="linked_sales">Linked Sales</option>
            <option value="independent">Independent</option>
          </select>
          <input type="date" value={filters.fromDate} onChange={(e) => setFilters((f) => ({ ...f, fromDate: e.target.value, page: 1 }))} className="input-field text-xs" />
          <input type="date" value={filters.toDate} onChange={(e) => setFilters((f) => ({ ...f, toDate: e.target.value, page: 1 }))} className="input-field text-xs" />
        </div>

        {loading ? (
          <LoadingState />
        ) : rows.length === 0 ? (
          <EmptyState title="No purchase challans found" action={<Link to="/purchases/new" className="btn-primary text-xs"><Plus className="w-4 h-4" />New Purchase</Link>} />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr>
                    <th className="th-cell">Date</th>
                    <th className="th-cell">Purchase No</th>
                    <th className="th-cell">Supplier</th>
                    <th className="th-cell">Linked Company</th>
                    <th className="th-cell">Project</th>
                    <th className="th-cell">Material</th>
                    <th className="th-cell">Vehicle</th>
                    <th className="th-cell text-right">Qty</th>
                    <th className="th-cell text-right">Total</th>
                    <th className="th-cell">Source</th>
                    <th className="th-cell">Payment</th>
                    <th className="th-cell text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r._id} className="hover:bg-slate-50">
                      <td className="td-cell text-xs">{formatDate(r.date)}</td>
                      <td className="td-cell text-xs font-semibold text-[#0F2C59]">{r.challanNumber}</td>
                      <td className="td-cell text-xs max-w-[150px] truncate">{r.supplier?.supplierName || '-'}</td>
                      <td className="td-cell text-xs max-w-[140px] truncate">{(r.linkedCompanies || []).map((c) => c.companyName).join(', ') || '-'}</td>
                      <td className="td-cell text-xs max-w-[120px] truncate">{r.project?.projectName || r.projectNameManual || '-'}</td>
                      <td className="td-cell text-xs max-w-[130px] truncate">{(r.materials || []).map((m) => m.materialName).join(', ') || '-'}</td>
                      <td className="td-cell text-xs font-mono">{r.vehicleNumber || '-'}</td>
                      <td className="td-cell text-xs text-right tabular-nums">{Number(r.totalQuantity || 0).toFixed(2)}</td>
                      <td className="td-cell text-xs text-right font-bold tabular-nums">{formatINR(r.finalAmount)}</td>
                      <td className="td-cell"><StatusBadge value={r.sourceType} /></td>
                      <td className="td-cell"><StatusBadge value={r.paymentStatus} /></td>
                      <td className="td-cell text-right">
                        <div className="inline-flex items-center gap-1">
                          <button type="button" onClick={() => openDetail(r._id)} className="p-1.5 rounded text-slate-600 hover:bg-slate-200 hover:text-[#0F2C59]">
                            <Eye className="w-4 h-4" />
                          </button>
                          {r.status === 'active' && r.sourceType === 'independent' && (
                            <button type="button" onClick={() => setCancelTarget(r)} className="p-1.5 rounded text-slate-500 hover:bg-red-50 hover:text-red-600">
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

      <Modal
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={`Purchase Challan: ${detail?.challanNumber || ''}`}
        subtitle={`Supplier: ${detail?.supplier?.supplierName || ''} • Vehicle: ${detail?.vehicleNumber || '-'}`}
        size="xl"
      >
        {detail && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-slate-50 p-3 rounded-lg border border-slate-200">
              <div><div className="text-slate-500">Date</div><div className="font-semibold">{formatDate(detail.date)}</div></div>
              <div><div className="text-slate-500">Source</div><StatusBadge value={detail.sourceType} /></div>
              <div><div className="text-slate-500">Linked Sales</div><div className="font-mono">{(detail.linkedSalesChallans || []).map((s) => s.challanNumber).join(', ') || 'None'}</div></div>
              <div><div className="text-slate-500">Outstanding</div><div className="font-bold text-[#F26419]">{formatINR(detail.outstandingAmount)}</div></div>
            </div>
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-xs">
                <thead>
                  <tr>
                    <th className="th-cell">Material</th>
                    <th className="th-cell text-right">Qty</th>
                    <th className="th-cell text-right">Allocated</th>
                    <th className="th-cell text-right">Rate</th>
                    <th className="th-cell text-right">Taxable</th>
                    <th className="th-cell text-right">GST</th>
                    <th className="th-cell text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {(detail.items || []).map((it) => (
                    <tr key={it._id}>
                      <td className="td-cell font-medium">{it.material?.materialName}</td>
                      <td className="td-cell text-right tabular-nums">{it.quantity} {it.unit}</td>
                      <td className="td-cell text-right tabular-nums">{it.allocatedQuantity || 0}</td>
                      <td className="td-cell text-right tabular-nums">{formatINR(it.purchaseRate)}</td>
                      <td className="td-cell text-right tabular-nums">{formatINR(it.taxableAmount)}</td>
                      <td className="td-cell text-right tabular-nums">{formatINR(it.gstAmount)} ({it.gstRate}%)</td>
                      <td className="td-cell text-right font-bold tabular-nums">{formatINR(it.finalAmount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        onConfirm={handleCancel}
        loading={cancelling}
        title="Cancel Purchase Challan"
        message={`Cancel Purchase Challan "${cancelTarget?.challanNumber}"?`}
        confirmText="Cancel"
      />
    </div>
  );
}
