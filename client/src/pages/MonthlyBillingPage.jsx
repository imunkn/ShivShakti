import { useState, useEffect, useMemo, useCallback } from 'react';
import { FilePlus2, FileText, FileSpreadsheet, Ban, Eye, Printer, Loader2, Search } from 'lucide-react';
import toast from 'react-hot-toast';
import { api, cachedGet, getApiError, downloadFileFromApi } from '../services/api';
import { formatINR, formatDate, firstDayOfMonthISO, todayISO, toQueryString } from '../utils/format';
import { PageHeader, StatusBadge, LoadingState, EmptyState, Modal, ConfirmDialog } from '../components/UI';
import { SearchableSelect } from '../components/SearchableSelect';
import { BrandLogo } from '../components/BrandLogo';

export default function MonthlyBillingPage() {
  const [tab, setTab] = useState('generate'); // 'generate' | 'history'
  const [companies, setCompanies] = useState([]);
  const [projects, setProjects] = useState([]);

  // Generator state
  const [company, setCompany] = useState('');
  const [project, setProject] = useState('');
  const [periodFrom, setPeriodFrom] = useState(firstDayOfMonthISO());
  const [periodTo, setPeriodTo] = useState(todayISO());
  const [invoiceDate, setInvoiceDate] = useState(todayISO());
  const [remarks, setRemarks] = useState('');
  const [fetching, setFetching] = useState(false);
  const [unbilled, setUnbilled] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);
  const [generating, setGenerating] = useState(false);

  // History state
  const [invoices, setInvoices] = useState([]);
  const [histLoading, setHistLoading] = useState(false);
  const [histSearch, setHistSearch] = useState('');
  const [viewInv, setViewInv] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    Promise.all([
      cachedGet('/companies?all=true'),
      cachedGet('/projects?all=true'),
    ]).then(([c, p]) => {
      setCompanies(c.data.data || []);
      setProjects(p.data.data || []);
    }).catch(() => {});
  }, []);

  const filteredProjects = useMemo(
    () => (company ? projects.filter((p) => String(p.company?._id || p.company) === String(company)) : []),
    [projects, company]
  );

  const loadInvoices = useCallback(async () => {
    setHistLoading(true);
    try {
      const res = await api.get(`/invoices${toQueryString({ search: histSearch, limit: 50 })}`);
      setInvoices(res.data.data || []);
    } catch (err) {
      toast.error(getApiError(err));
    } finally {
      setHistLoading(false);
    }
  }, [histSearch]);

  useEffect(() => {
    if (tab === 'history') loadInvoices();
  }, [tab, loadInvoices]);

  const fetchUnbilled = async () => {
    if (!company) return toast.error('Please select a company first.');
    setFetching(true);
    try {
      const res = await api.get(`/invoices/unbilled${toQueryString({ company, project, fromDate: periodFrom, toDate: periodTo })}`);
      setUnbilled(res.data.data);
      setSelectedIds((res.data.data?.challans || []).map((c) => c._id));
    } catch (err) {
      toast.error(getApiError(err));
    } finally {
      setFetching(false);
    }
  };

  const toggleChallan = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const selectedTotal = useMemo(() => {
    if (!unbilled) return 0;
    return unbilled.challans
      .filter((c) => selectedIds.includes(c._id))
      .reduce((s, c) => s + (c.finalAmount || 0), 0);
  }, [unbilled, selectedIds]);

  const handleGenerateInvoice = async () => {
    if (!company || selectedIds.length === 0) return toast.error('Select at least one challan to invoice.');
    setGenerating(true);
    try {
      const res = await api.post('/invoices', {
        company,
        project: project || null,
        periodFrom,
        periodTo,
        invoiceDate,
        challanIds: selectedIds,
        remarks,
      });
      toast.success(res.data?.message || 'Invoice generated!');
      setUnbilled(null);
      setSelectedIds([]);
      setViewInv(res.data.data);
      setTab('history');
      loadInvoices();
    } catch (err) {
      toast.error(getApiError(err));
    } finally {
      setGenerating(false);
    }
  };

  const openInvoice = async (id) => {
    try {
      const res = await api.get(`/invoices/${id}`);
      setViewInv(res.data.data);
    } catch (err) {
      toast.error(getApiError(err));
    }
  };

  const handleCancelInvoice = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    try {
      await api.post(`/invoices/${cancelTarget._id}/cancel`, { reason: 'Cancelled by user' });
      toast.success('Invoice cancelled and challans returned to unbilled.');
      setCancelTarget(null);
      loadInvoices();
    } catch (err) {
      toast.error(getApiError(err));
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Monthly Billing & Invoices"
        subtitle="Consolidate unbilled daily sales challans by company & date range into GST tax invoices (duplicate billing protected)."
        actions={
          <div className="flex bg-white border border-slate-200 rounded-md p-0.5">
            <button type="button" onClick={() => setTab('generate')} className={`px-3 py-1.5 text-xs font-semibold rounded ${tab === 'generate' ? 'bg-[#0F2C59] text-white' : 'text-slate-600'}`}>
              Generate Invoice
            </button>
            <button type="button" onClick={() => setTab('history')} className={`px-3 py-1.5 text-xs font-semibold rounded ${tab === 'history' ? 'bg-[#0F2C59] text-white' : 'text-slate-600'}`}>
              Invoice History
            </button>
          </div>
        }
      />

      {tab === 'generate' && (
        <div className="space-y-4">
          <div className="card p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
            <div className="lg:col-span-2">
              <label className="label-text">Company *</label>
              <SearchableSelect
                placeholder="Select company..."
                value={company}
                onChange={(v) => { setCompany(v); setProject(''); setUnbilled(null); }}
                options={companies.map((c) => ({ value: c._id, label: c.companyName, sublabel: c.gstin }))}
              />
            </div>
            <div>
              <label className="label-text">Project (Optional)</label>
              <select value={project} onChange={(e) => setProject(e.target.value)} className="input-field">
                <option value="">All Projects</option>
                {filteredProjects.map((p) => <option key={p._id} value={p._id}>{p.projectName}</option>)}
              </select>
            </div>
            <div>
              <label className="label-text">From Date *</label>
              <input type="date" value={periodFrom} onChange={(e) => setPeriodFrom(e.target.value)} className="input-field" />
            </div>
            <div>
              <label className="label-text">To Date *</label>
              <input type="date" value={periodTo} onChange={(e) => setPeriodTo(e.target.value)} className="input-field" />
            </div>
            <button type="button" onClick={fetchUnbilled} disabled={fetching} className="btn-navy py-2">
              {fetching && <Loader2 className="w-4 h-4 animate-spin" />}
              Fetch Challans
            </button>
          </div>

          {unbilled && (
            unbilled.challans.length === 0 ? (
              <div className="card"><EmptyState title="No unbilled challans found" message="Try expanding your date range or checking Invoice History." /></div>
            ) : (
              <div className="space-y-4">
                <div className="card overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F2C59]">
                      Unbilled Challans ({selectedIds.length} / {unbilled.challans.length} selected)
                    </h3>
                    <button
                      type="button"
                      onClick={() => setSelectedIds(selectedIds.length === unbilled.challans.length ? [] : unbilled.challans.map((c) => c._id))}
                      className="text-xs font-medium text-[#F26419]"
                    >
                      {selectedIds.length === unbilled.challans.length ? 'Clear All' : 'Select All'}
                    </button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr>
                          <th className="th-cell w-10">Sel</th>
                          <th className="th-cell">Date</th>
                          <th className="th-cell">Challan No</th>
                          <th className="th-cell">Project</th>
                          <th className="th-cell">Vehicle</th>
                          <th className="th-cell text-right">Qty</th>
                          <th className="th-cell text-right">Taxable</th>
                          <th className="th-cell text-right">GST</th>
                          <th className="th-cell text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody>
                        {unbilled.challans.map((c) => (
                          <tr key={c._id} className="hover:bg-slate-50 cursor-pointer" onClick={() => toggleChallan(c._id)}>
                            <td className="td-cell">
                              <input type="checkbox" checked={selectedIds.includes(c._id)} onChange={() => {}} />
                            </td>
                            <td className="td-cell">{formatDate(c.date)}</td>
                            <td className="td-cell font-semibold text-[#0F2C59]">{c.challanNumber}</td>
                            <td className="td-cell">{c.project?.projectName || c.projectNameManual || '-'}</td>
                            <td className="td-cell font-mono">{c.vehicleNumber}</td>
                            <td className="td-cell text-right tabular-nums">{Number(c.totalQuantity).toFixed(2)}</td>
                            <td className="td-cell text-right tabular-nums">{formatINR(c.taxableAmount)}</td>
                            <td className="td-cell text-right tabular-nums">{formatINR(c.gstAmount)}</td>
                            <td className="td-cell text-right font-bold tabular-nums">{formatINR(c.finalAmount)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Grouped Material Summary */}
                <div className="card overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F2C59]">
                      Material-wise Preview (Different Rates Shown Separately)
                    </h3>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr>
                          <th className="th-cell">Material</th>
                          <th className="th-cell text-right">Qty</th>
                          <th className="th-cell">Unit</th>
                          <th className="th-cell text-right">Rate</th>
                          <th className="th-cell text-right">Taxable</th>
                          <th className="th-cell text-right">GST %</th>
                          <th className="th-cell text-right">GST Amt</th>
                          <th className="th-cell text-right">Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(unbilled.groupedItems || []).map((g, idx) => (
                          <tr key={idx}>
                            <td className="td-cell font-medium">{g.materialName}</td>
                            <td className="td-cell text-right tabular-nums">{Number(g.quantity).toFixed(2)}</td>
                            <td className="td-cell">{g.unit}</td>
                            <td className="td-cell text-right tabular-nums">{formatINR(g.rate)}</td>
                            <td className="td-cell text-right tabular-nums">{formatINR(g.taxableAmount)}</td>
                            <td className="td-cell text-right">{g.gstRate}%</td>
                            <td className="td-cell text-right tabular-nums">{formatINR(g.gstAmount)}</td>
                            <td className="td-cell text-right font-bold tabular-nums">{formatINR(g.totalAmount)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="card p-4 bg-[#0F2C59] text-white flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-4">
                    <div>
                      <label className="block text-[10px] uppercase text-slate-300 mb-1">Invoice Date</label>
                      <input type="date" value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} className="px-2 py-1.5 rounded text-xs text-[#0F172A]" />
                    </div>
                    <div>
                      <label className="block text-[10px] uppercase text-slate-300 mb-1">Invoice Remarks</label>
                      <input type="text" value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Optional note" className="px-2 py-1.5 rounded text-xs text-[#0F172A] w-52" />
                    </div>
                    <div>
                      <div className="text-[10px] uppercase text-slate-300">Selected Invoice Total</div>
                      <div className="text-xl font-bold text-[#F26419] tabular-nums">{formatINR(selectedTotal)}</div>
                    </div>
                  </div>
                  <button type="button" onClick={handleGenerateInvoice} disabled={generating || selectedIds.length === 0} className="btn-primary px-6 py-2.5">
                    {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <FilePlus2 className="w-4 h-4" />}
                    Generate Monthly Invoice
                  </button>
                </div>
              </div>
            )
          )}
        </div>
      )}

      {tab === 'history' && (
        <div className="card overflow-hidden">
          <div className="p-3 border-b border-slate-200 bg-slate-50/70">
            <div className="relative max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input type="text" value={histSearch} onChange={(e) => setHistSearch(e.target.value)} placeholder="Search invoice no or company..." className="input-field pl-9 text-xs" />
            </div>
          </div>
          {histLoading ? (
            <LoadingState />
          ) : invoices.length === 0 ? (
            <EmptyState title="No invoices generated yet" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr>
                    <th className="th-cell">Invoice No</th>
                    <th className="th-cell">Date</th>
                    <th className="th-cell">Billing Period</th>
                    <th className="th-cell">Company</th>
                    <th className="th-cell">Due Date</th>
                    <th className="th-cell text-right">Total</th>
                    <th className="th-cell text-right">Paid</th>
                    <th className="th-cell text-right">Outstanding</th>
                    <th className="th-cell">Status</th>
                    <th className="th-cell text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {invoices.map((inv) => (
                    <tr key={inv._id} className="hover:bg-slate-50">
                      <td className="td-cell font-semibold text-[#0F2C59]">{inv.invoiceNumber}</td>
                      <td className="td-cell">{formatDate(inv.invoiceDate)}</td>
                      <td className="td-cell">{formatDate(inv.periodFrom)} – {formatDate(inv.periodTo)}</td>
                      <td className="td-cell">{inv.companySnapshot?.companyName || inv.company?.companyName}</td>
                      <td className="td-cell">{formatDate(inv.dueDate)}</td>
                      <td className="td-cell text-right font-bold tabular-nums">{formatINR(inv.finalAmount)}</td>
                      <td className="td-cell text-right text-emerald-700 tabular-nums">{formatINR(inv.paidAmount)}</td>
                      <td className="td-cell text-right text-[#F26419] font-semibold tabular-nums">{formatINR(inv.outstandingAmount)}</td>
                      <td className="td-cell"><StatusBadge value={inv.paymentStatus} /></td>
                      <td className="td-cell text-right">
                        <div className="inline-flex items-center gap-1">
                          <button type="button" onClick={() => openInvoice(inv._id)} className="p-1.5 rounded text-slate-600 hover:bg-slate-200" title="View">
                            <Eye className="w-4 h-4" />
                          </button>
                          <button type="button" onClick={() => downloadFileFromApi(`/invoices/${inv._id}/pdf`, `${inv.invoiceNumber}.pdf`)} className="p-1.5 rounded text-red-600 hover:bg-red-50" title="PDF">
                            <FileText className="w-4 h-4" />
                          </button>
                          <button type="button" onClick={() => downloadFileFromApi(`/invoices/${inv._id}/csv`, `${inv.invoiceNumber}.csv`)} className="p-1.5 rounded text-emerald-600 hover:bg-emerald-50" title="CSV">
                            <FileSpreadsheet className="w-4 h-4" />
                          </button>
                          {inv.status === 'active' && inv.paidAmount === 0 && (
                            <button type="button" onClick={() => setCancelTarget(inv)} className="p-1.5 rounded text-slate-500 hover:bg-red-50 hover:text-red-600" title="Cancel">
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
          )}
        </div>
      )}

      {/* Invoice Viewer Modal */}
      <Modal
        open={Boolean(viewInv)}
        onClose={() => setViewInv(null)}
        title={`Tax Invoice — ${viewInv?.invoiceNumber || ''}`}
        size="xl"
        footer={
          viewInv && (
            <>
              <button type="button" onClick={() => window.print()} className="btn-secondary text-xs"><Printer className="w-4 h-4" /> Print</button>
              <button type="button" onClick={() => downloadFileFromApi(`/invoices/${viewInv._id}/csv`, `${viewInv.invoiceNumber}.csv`)} className="btn-secondary text-xs"><FileSpreadsheet className="w-4 h-4 text-emerald-600" /> CSV</button>
              <button type="button" onClick={() => downloadFileFromApi(`/invoices/${viewInv._id}/pdf`, `${viewInv.invoiceNumber}.pdf`)} className="btn-primary text-xs"><FileText className="w-4 h-4" /> Download PDF</button>
            </>
          )
        }
      >
        {viewInv && (
          <div className="space-y-4 text-xs print-full">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <BrandLogo light={false} size="lg" />
              <div className="text-right">
                <div className="text-sm font-bold text-[#0F2C59]">TAX INVOICE</div>
                <div className="text-[11px] text-slate-500">{viewInv.invoiceNumber}</div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4 bg-slate-50 p-4 rounded-lg border border-slate-200">
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-500 mb-1">Bill To</div>
                <div className="text-sm font-bold text-[#0F2C59]">{viewInv.companySnapshot?.companyName}</div>
                <div className="text-slate-600">{viewInv.companySnapshot?.billingAddress}</div>
                <div className="text-slate-600">State: {viewInv.companySnapshot?.state} • GSTIN: {viewInv.companySnapshot?.gstin || 'Unregistered'}</div>
              </div>
              <div className="text-right">
                <div className="font-bold text-[#0F2C59] text-sm">{viewInv.invoiceNumber}</div>
                <div>Date: {formatDate(viewInv.invoiceDate)} • Due: {formatDate(viewInv.dueDate)}</div>
                <div>Period: {formatDate(viewInv.periodFrom)} to {formatDate(viewInv.periodTo)}</div>
                <div className="mt-1"><StatusBadge value={viewInv.paymentStatus} /></div>
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-xs">
                <thead>
                  <tr>
                    <th className="th-cell">Material</th>
                    <th className="th-cell text-right">Qty</th>
                    <th className="th-cell text-right">Rate</th>
                    <th className="th-cell text-right">Taxable</th>
                    <th className="th-cell text-right">GST</th>
                    <th className="th-cell text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {(viewInv.groupedItems || []).map((g, i) => (
                    <tr key={i}>
                      <td className="td-cell font-medium">{g.materialName} <span className="text-slate-400">({(g.challanNumbers || []).join(', ')})</span></td>
                      <td className="td-cell text-right tabular-nums">{Number(g.quantity).toFixed(2)} {g.unit}</td>
                      <td className="td-cell text-right tabular-nums">{formatINR(g.rate)}</td>
                      <td className="td-cell text-right tabular-nums">{formatINR(g.taxableAmount)}</td>
                      <td className="td-cell text-right tabular-nums">{formatINR(g.gstAmount)} ({g.gstRate}%)</td>
                      <td className="td-cell text-right font-bold tabular-nums">{formatINR(g.totalAmount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end">
              <div className="w-72 space-y-1.5 border border-slate-200 rounded-lg p-3 bg-slate-50">
                <div className="flex justify-between"><span>Taxable Value</span><span className="tabular-nums">{formatINR(viewInv.taxableAmount)}</span></div>
                {viewInv.taxType === 'IGST' ? (
                  <div className="flex justify-between"><span>IGST</span><span className="tabular-nums">{formatINR(viewInv.igstAmount)}</span></div>
                ) : (
                  <>
                    <div className="flex justify-between"><span>CGST</span><span className="tabular-nums">{formatINR(viewInv.cgstAmount)}</span></div>
                    <div className="flex justify-between"><span>SGST</span><span className="tabular-nums">{formatINR(viewInv.sgstAmount)}</span></div>
                  </>
                )}
                <div className="flex justify-between"><span>Transport / Other</span><span className="tabular-nums">{formatINR((viewInv.transportCharges || 0) + (viewInv.otherCharges || 0))}</span></div>
                <div className="flex justify-between"><span>Round Off</span><span className="tabular-nums">{formatINR(viewInv.roundOffAmount)}</span></div>
                <div className="flex justify-between pt-2 border-t border-slate-300 font-bold text-sm text-[#0F2C59]">
                  <span>Grand Total</span><span className="tabular-nums">{formatINR(viewInv.finalAmount)}</span>
                </div>
                <div className="flex justify-between text-emerald-700"><span>Paid</span><span className="tabular-nums">{formatINR(viewInv.paidAmount)}</span></div>
                <div className="flex justify-between text-[#F26419] font-bold"><span>Outstanding</span><span className="tabular-nums">{formatINR(viewInv.outstandingAmount)}</span></div>
              </div>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        onConfirm={handleCancelInvoice}
        loading={cancelling}
        title="Cancel Invoice"
        message={`Cancel Invoice "${cancelTarget?.invoiceNumber}"? All included challans will be unlocked and returned to unbilled status.`}
        confirmText="Cancel Invoice"
      />
    </div>
  );
}
