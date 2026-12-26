import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Save, Loader2, Ban, Search, CheckCircle2, AlertTriangle } from 'lucide-react';
import toast from 'react-hot-toast';
import { api, getApiError } from '../services/api';
import { formatINR, formatDate, todayISO, PAYMENT_MODES, toQueryString } from '../utils/format';
import { PageHeader, StatCard, StatusBadge, LoadingState, EmptyState, Pagination, ConfirmDialog } from '../components/UI';
import { SearchableSelect } from '../components/SearchableSelect';

export function PaymentEntryPage({ direction = 'receive' }) {
  const isReceive = direction === 'receive';
  const navigate = useNavigate();
  const [parties, setParties] = useState([]);
  const [partyId, setPartyId] = useState('');
  const [date, setDate] = useState(todayISO());
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState('bank_transfer');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [remarks, setRemarks] = useState('');
  const [pendingDocs, setPendingDocs] = useState([]);
  const [allocMap, setAllocMap] = useState({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setPartyId('');
    setPendingDocs([]);
    setAllocMap({});
    api.get(isReceive ? '/companies?all=true' : '/suppliers?all=true').then((r) => setParties(r.data.data || [])).catch(() => {});
  }, [isReceive]);

  useEffect(() => {
    if (!partyId) {
      setPendingDocs([]);
      return;
    }
    api
      .get(`/payments/pending-documents${toQueryString({ partyType: isReceive ? 'company' : 'supplier', partyId })}`)
      .then((r) => {
        const d = r.data.data;
        if (isReceive) {
          const docs = [
            ...(d.invoices || []).map((i) => ({
              targetType: 'sales_invoice',
              targetId: i._id,
              number: i.invoiceNumber,
              date: i.invoiceDate,
              total: i.finalAmount,
              outstanding: i.outstandingAmount,
              label: 'Monthly Invoice',
            })),
            ...(d.challans || []).map((c) => ({
              targetType: 'sales_challan',
              targetId: c._id,
              number: c.challanNumber,
              date: c.date,
              total: c.finalAmount,
              outstanding: c.outstandingAmount,
              label: 'Unbilled Challan',
            })),
          ];
          setPendingDocs(docs);
        } else {
          setPendingDocs(
            (d.purchases || []).map((p) => ({
              targetType: 'purchase_challan',
              targetId: p._id,
              number: p.challanNumber,
              date: p.date,
              total: p.finalAmount,
              outstanding: p.outstandingAmount,
              label: p.sourceType === 'linked_sales' ? 'Linked Purchase' : 'Purchase',
            }))
          );
        }
        setAllocMap({});
      })
      .catch(() => {});
  }, [partyId, isReceive]);

  const totalAllocated = Object.values(allocMap).reduce((s, v) => s + (Number(v) || 0), 0);
  const unallocatedAdvance = Math.max(0, (Number(amount) || 0) - totalAllocated);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!partyId) return toast.error(`Select a ${isReceive ? 'company' : 'supplier'}.`);
    if (Number(amount) <= 0) return toast.error('Enter a valid amount.');
    if (totalAllocated > Number(amount)) return toast.error('Allocated total exceeds payment amount.');

    const allocations = Object.entries(allocMap)
      .filter(([, val]) => Number(val) > 0)
      .map(([key, val]) => {
        const [targetType, targetId] = key.split(':');
        return { targetType, targetId, amount: Number(val) };
      });

    setSubmitting(true);
    try {
      const res = await api.post('/payments', {
        direction,
        ...(isReceive ? { company: partyId } : { supplier: partyId }),
        date,
        amount: Number(amount),
        mode,
        referenceNumber,
        remarks,
        idempotencyKey: `${direction}-${partyId}-${date}-${amount}-${referenceNumber}-${Date.now()}`,
        allocations,
      });
      toast.success(res.data?.message || 'Payment recorded!');
      navigate('/payments');
    } catch (err) {
      toast.error(getApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={isReceive ? 'Receive Payment (From Company)' : 'Make Payment (To Supplier)'}
        subtitle="Record full, partial, or advance payments and allocate them against pending invoices/challans."
      />
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="card p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="label-text">{isReceive ? 'Company *' : 'Supplier *'}</label>
            <SearchableSelect
              placeholder={`Select ${isReceive ? 'company' : 'supplier'}...`}
              value={partyId}
              onChange={setPartyId}
              options={parties.map((p) => ({ value: p._id, label: isReceive ? p.companyName : p.supplierName }))}
            />
          </div>
          <div>
            <label className="label-text">Payment Date *</label>
            <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} className="input-field" />
          </div>
          <div>
            <label className="label-text">Amount (₹) *</label>
            <input type="number" required step="0.01" min="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className="input-field font-bold" placeholder="0.00" />
          </div>
          <div>
            <label className="label-text">Payment Mode</label>
            <select value={mode} onChange={(e) => setMode(e.target.value)} className="input-field">
              {PAYMENT_MODES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
            </select>
          </div>
          <div>
            <label className="label-text">Reference / UTR / Cheque No</label>
            <input type="text" value={referenceNumber} onChange={(e) => setReferenceNumber(e.target.value)} className="input-field" placeholder="Transaction reference" />
          </div>
          <div>
            <label className="label-text">Remarks</label>
            <input type="text" value={remarks} onChange={(e) => setRemarks(e.target.value)} className="input-field" />
          </div>
        </div>

        {partyId && (
          <div className="card overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F2C59]">
                Allocate Against Pending {isReceive ? 'Invoices / Challans' : 'Purchase Challans'} (Optional — leave blank for advance)
              </h3>
              <span className="text-xs text-slate-600">
                Allocated: <strong className="text-[#0F2C59]">{formatINR(totalAllocated)}</strong> • Advance/Unallocated: <strong className="text-[#F26419]">{formatINR(unallocatedAdvance)}</strong>
              </span>
            </div>
            {pendingDocs.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">No pending unpaid documents found. Amount will be saved as an advance.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr>
                      <th className="th-cell">Document</th>
                      <th className="th-cell">Type</th>
                      <th className="th-cell">Date</th>
                      <th className="th-cell text-right">Total</th>
                      <th className="th-cell text-right">Pending</th>
                      <th className="th-cell text-right w-40">Allocate (₹)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pendingDocs.map((doc) => {
                      const key = `${doc.targetType}:${doc.targetId}`;
                      return (
                        <tr key={key} className="hover:bg-slate-50">
                          <td className="td-cell font-semibold text-[#0F2C59]">{doc.number}</td>
                          <td className="td-cell">{doc.label}</td>
                          <td className="td-cell">{formatDate(doc.date)}</td>
                          <td className="td-cell text-right tabular-nums">{formatINR(doc.total)}</td>
                          <td className="td-cell text-right font-bold text-[#F26419] tabular-nums">{formatINR(doc.outstanding)}</td>
                          <td className="td-cell text-right">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              max={doc.outstanding}
                              value={allocMap[key] || ''}
                              onChange={(e) => setAllocMap((prev) => ({ ...prev, [key]: e.target.value }))}
                              placeholder="0.00"
                              className="input-field py-1 text-right text-xs"
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => navigate('/payments')} className="btn-secondary">Cancel</button>
          <button type="submit" disabled={submitting} className="btn-primary px-6">
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {isReceive ? 'Record Receipt' : 'Record Payment'}
          </button>
        </div>
      </form>
    </div>
  );
}

export function PaymentHistoryPage() {
  const [rows, setRows] = useState([]);
  const [summary, setSummary] = useState({ totalReceived: 0, totalMade: 0 });
  const [pagination, setPagination] = useState(null);
  const [filters, setFilters] = useState({ direction: '', search: '', fromDate: '', toDate: '', page: 1 });
  const [loading, setLoading] = useState(true);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelling, setCancelling] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get(`/payments${toQueryString({ ...filters, limit: 25 })}`);
      setRows(res.data.data || []);
      setSummary(res.data.summary || { totalReceived: 0, totalMade: 0 });
      setPagination(res.data.pagination || null);
    } catch (err) {
      toast.error(getApiError(err));
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => { load(); }, [load]);

  const handleCancel = async () => {
    setCancelling(true);
    try {
      await api.post(`/payments/${cancelTarget._id}/cancel`, { reason: 'Reversed from Payment History' });
      toast.success('Payment reversed safely.');
      setCancelTarget(null);
      load();
    } catch (err) {
      toast.error(getApiError(err));
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader title="Payment History" subtitle="Complete audit trail of all incoming collections and outgoing supplier payments." />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <StatCard label="Total Received (Companies)" value={formatINR(summary.totalReceived)} icon={CheckCircle2} accent="green" />
        <StatCard label="Total Paid (Suppliers)" value={formatINR(summary.totalMade)} icon={AlertTriangle} accent="orange" />
      </div>
      <div className="card overflow-hidden">
        <div className="p-3 bg-slate-50/70 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-4 gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input type="text" placeholder="Search payment no or ref..." value={filters.search} onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value, page: 1 }))} className="input-field pl-9 text-xs" />
          </div>
          <select value={filters.direction} onChange={(e) => setFilters((f) => ({ ...f, direction: e.target.value, page: 1 }))} className="input-field text-xs">
            <option value="">All Directions</option>
            <option value="receive">Received (Companies)</option>
            <option value="make">Made (Suppliers)</option>
          </select>
          <input type="date" value={filters.fromDate} onChange={(e) => setFilters((f) => ({ ...f, fromDate: e.target.value, page: 1 }))} className="input-field text-xs" />
          <input type="date" value={filters.toDate} onChange={(e) => setFilters((f) => ({ ...f, toDate: e.target.value, page: 1 }))} className="input-field text-xs" />
        </div>
        {loading ? <LoadingState /> : rows.length === 0 ? <EmptyState title="No payments found" /> : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr>
                    <th className="th-cell">Date</th>
                    <th className="th-cell">Payment No</th>
                    <th className="th-cell">Type</th>
                    <th className="th-cell">Party</th>
                    <th className="th-cell">Mode</th>
                    <th className="th-cell">Reference</th>
                    <th className="th-cell text-right">Amount</th>
                    <th className="th-cell text-right">Unallocated</th>
                    <th className="th-cell text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((p) => (
                    <tr key={p._id} className="hover:bg-slate-50">
                      <td className="td-cell">{formatDate(p.date)}</td>
                      <td className="td-cell font-semibold text-[#0F2C59]">{p.paymentNumber}</td>
                      <td className="td-cell"><StatusBadge value={p.direction} label={p.direction === 'receive' ? 'Received' : 'Paid Out'} /></td>
                      <td className="td-cell">{p.company?.companyName || p.supplier?.supplierName || '-'}</td>
                      <td className="td-cell uppercase">{String(p.mode).replace('_', ' ')}</td>
                      <td className="td-cell font-mono">{p.referenceNumber || '-'}</td>
                      <td className="td-cell text-right font-bold tabular-nums">{formatINR(p.amount)}</td>
                      <td className="td-cell text-right text-slate-600 tabular-nums">{formatINR(p.unallocatedAmount)}</td>
                      <td className="td-cell text-right">
                        {p.status === 'active' && (
                          <button type="button" onClick={() => setCancelTarget(p)} className="p-1.5 rounded text-slate-500 hover:bg-red-50 hover:text-red-600" title="Reverse Payment">
                            <Ban className="w-4 h-4" />
                          </button>
                        )}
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
      <ConfirmDialog
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        onConfirm={handleCancel}
        loading={cancelling}
        title="Reverse Payment"
        message={`Reverse payment "${cancelTarget?.paymentNumber}"? All allocated invoice/challan balances will automatically recalculate.`}
        confirmText="Reverse Payment"
      />
    </div>
  );
}

export function OutstandingPage({ type = 'receivables' }) {
  const isReceivables = type === 'receivables';
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api
      .get(`/payments/outstanding/${type}`)
      .then((r) => setData(r.data.data))
      .catch((err) => toast.error(getApiError(err)))
      .finally(() => setLoading(false));
  }, [type]);

  if (loading) return <LoadingState />;

  return (
    <div className="space-y-4">
      <PageHeader
        title={isReceivables ? 'Outstanding Receivables' : 'Outstanding Payables'}
        subtitle={isReceivables ? 'Pending balances due from companies.' : 'Pending balances payable to suppliers.'}
      />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <StatCard label={isReceivables ? 'Total Receivable' : 'Total Payable'} value={formatINR(data?.totalOutstanding)} accent={isReceivables ? 'navy' : 'orange'} />
        <StatCard label="Pending Parties" value={(data?.rows || []).length} accent="slate" />
        <StatCard label="Overdue Documents" value={data?.overdueCount || 0} accent="red" />
      </div>
      <div className="card overflow-hidden">
        {(data?.rows || []).length === 0 ? <EmptyState title="All balances are settled!" /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr>
                  <th className="th-cell">{isReceivables ? 'Company' : 'Supplier'}</th>
                  <th className="th-cell">Mobile</th>
                  <th className="th-cell text-right">Opening</th>
                  <th className="th-cell text-right">{isReceivables ? 'Total Sales' : 'Total Purchases'}</th>
                  <th className="th-cell text-right">{isReceivables ? 'Received' : 'Paid'}</th>
                  <th className="th-cell text-right">Outstanding</th>
                </tr>
              </thead>
              <tbody>
                {(data?.rows || []).map((r) => (
                  <tr key={r.partyId} className="hover:bg-slate-50">
                    <td className="td-cell font-semibold text-[#0F2C59]">{r.name}</td>
                    <td className="td-cell">{r.mobile || '-'}</td>
                    <td className="td-cell text-right tabular-nums">{formatINR(r.openingBalance)}</td>
                    <td className="td-cell text-right tabular-nums">{formatINR(r.totalAmount)}</td>
                    <td className="td-cell text-right text-emerald-700 tabular-nums">{formatINR(r.settledAmount)}</td>
                    <td className="td-cell text-right font-bold text-[#F26419] tabular-nums">{formatINR(r.outstanding)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
