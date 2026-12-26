import { useState, useEffect, useCallback } from 'react';
import { FileSpreadsheet, FileText, Printer } from 'lucide-react';
import toast from 'react-hot-toast';
import { api, cachedGet, getApiError, downloadFileFromApi } from '../services/api';
import { formatINR, formatDate, toQueryString } from '../utils/format';
import { PageHeader, StatCard, LoadingState, EmptyState, StatusBadge } from '../components/UI';
import { SearchableSelect } from '../components/SearchableSelect';

export default function LedgerPage({ partyType = 'company' }) {
  const isCompany = partyType === 'company';
  const [parties, setParties] = useState([]);
  const [partyId, setPartyId] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [ledger, setLedger] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setPartyId('');
    setLedger(null);
    cachedGet(isCompany ? '/companies?all=true' : '/suppliers?all=true')
      .then((r) => setParties(r.data.data || []))
      .catch(() => {});
  }, [isCompany]);

  const loadLedger = useCallback(async () => {
    if (!partyId) return;
    setLoading(true);
    try {
      const res = await api.get(
        `/ledgers/${partyType}/${partyId}${toQueryString({ fromDate, toDate })}`
      );
      setLedger(res.data.data);
    } catch (err) {
      toast.error(getApiError(err));
    } finally {
      setLoading(false);
    }
  }, [partyType, partyId, fromDate, toDate]);

  useEffect(() => {
    loadLedger();
  }, [loadLedger]);

  const handleExport = async (format) => {
    if (!partyId) return;
    const reportType = isCompany ? 'company-ledger' : 'supplier-ledger';
    const qs = toQueryString({
      format,
      fromDate,
      toDate,
      ...(isCompany ? { company: partyId } : { supplier: partyId }),
    });
    try {
      await downloadFileFromApi(`/reports/${reportType}/export${qs}`, `${reportType}.${format}`);
    } catch (err) {
      toast.error(getApiError(err));
    }
  };

  const s = ledger?.summary || {};

  return (
    <div className="space-y-4">
      <PageHeader
        title={isCompany ? 'Company Ledger' : 'Supplier Ledger'}
        subtitle={
          isCompany
            ? 'Opening balance, daily challans, billed invoices, receipts, and running receivable balance.'
            : 'Opening balance, linked & independent purchases, payments made, and running payable balance.'
        }
        actions={
          partyId && (
            <>
              <button type="button" onClick={() => handleExport('csv')} className="btn-secondary text-xs">
                <FileSpreadsheet className="w-4 h-4 text-emerald-600" /> CSV
              </button>
              <button type="button" onClick={() => handleExport('pdf')} className="btn-secondary text-xs">
                <FileText className="w-4 h-4 text-red-600" /> PDF
              </button>
              <button type="button" onClick={() => window.print()} className="btn-secondary text-xs">
                <Printer className="w-4 h-4" /> Print
              </button>
            </>
          )
        }
      />

      <div className="card p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 no-print">
        <div className="lg:col-span-2">
          <label className="label-text">Select {isCompany ? 'Company' : 'Supplier'}</label>
          <SearchableSelect
            placeholder={`Search ${isCompany ? 'company' : 'supplier'}...`}
            value={partyId}
            onChange={setPartyId}
            options={parties.map((p) => ({
              value: p._id,
              label: isCompany ? p.companyName : p.supplierName,
              sublabel: `${p.state || ''} ${p.gstin ? `• ${p.gstin}` : ''}`,
            }))}
          />
        </div>
        <div>
          <label className="label-text">From Date</label>
          <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="input-field" />
        </div>
        <div>
          <label className="label-text">To Date</label>
          <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="input-field" />
        </div>
      </div>

      {!partyId ? (
        <div className="card"><EmptyState title={`Select a ${isCompany ? 'company' : 'supplier'} to view ledger`} message="Choose a party above to load opening balance, transactions, and running balance." /></div>
      ) : loading ? (
        <div className="card"><LoadingState /></div>
      ) : ledger ? (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
            <StatCard label="Opening Balance" value={formatINR(s.openingBalance)} accent="slate" />
            <StatCard label={isCompany ? 'Total Sales' : 'Total Purchases'} value={formatINR(isCompany ? s.totalSales : s.totalPurchases)} accent="navy" />
            {isCompany && <StatCard label="Total Billed" value={formatINR(s.totalBilled)} accent="blue" />}
            <StatCard label={isCompany ? 'Total Received' : 'Total Paid'} value={formatINR(isCompany ? s.totalReceived : s.totalPaid)} accent="green" />
            <StatCard label={isCompany ? 'Outstanding' : 'Outstanding Payable'} value={formatINR(isCompany ? s.outstanding : s.outstandingPayable)} accent="orange" />
            <StatCard label="Closing Balance" value={formatINR(s.closingBalance)} accent={s.closingBalance > 0 ? 'red' : 'green'} />
          </div>

          <div className="card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr>
                    <th className="th-cell">Date</th>
                    <th className="th-cell">{isCompany ? 'Challan No' : 'Purchase No'}</th>
                    <th className="th-cell">{isCompany ? 'Invoice / Ref' : 'Linked Sale'}</th>
                    {!isCompany && <th className="th-cell">Company</th>}
                    <th className="th-cell">Vehicle</th>
                    <th className="th-cell">Project</th>
                    <th className="th-cell">Material</th>
                    <th className="th-cell text-right">Qty</th>
                    <th className="th-cell text-right">Taxable</th>
                    <th className="th-cell text-right">GST</th>
                    <th className="th-cell text-right">{isCompany ? 'Debit (Sale)' : 'Credit (Buy)'}</th>
                    <th className="th-cell text-right">{isCompany ? 'Credit (Paid)' : 'Debit (Paid)'}</th>
                    <th className="th-cell text-right">Balance</th>
                    <th className="th-cell">Status</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="bg-slate-50 font-semibold">
                    <td colSpan={isCompany ? 11 : 12} className="td-cell text-slate-600">Opening Balance</td>
                    <td className="td-cell text-right tabular-nums text-[#0F2C59]">{formatINR(s.openingBalance)}</td>
                    <td className="td-cell">-</td>
                  </tr>
                  {(ledger.entries || []).length === 0 ? (
                    <tr><td colSpan={14} className="td-cell text-center text-slate-400 py-8">No ledger entries in this period.</td></tr>
                  ) : (
                    (ledger.entries || []).map((e, idx) => (
                      <tr key={`${e.id}-${idx}`} className={e.entryType === 'payment' ? 'bg-emerald-50/40' : 'hover:bg-slate-50'}>
                        <td className="td-cell">{formatDate(e.date)}</td>
                        <td className="td-cell font-semibold text-[#0F2C59]">{e.challanNumber}</td>
                        <td className="td-cell font-mono">{isCompany ? e.invoiceNumber : e.linkedSalesChallan}</td>
                        {!isCompany && <td className="td-cell max-w-[130px] truncate">{e.companyName}</td>}
                        <td className="td-cell font-mono">{e.vehicleNumber}</td>
                        <td className="td-cell max-w-[120px] truncate">{e.projectName}</td>
                        <td className="td-cell max-w-[150px] truncate">{e.material}</td>
                        <td className="td-cell text-right tabular-nums">{e.quantity ? Number(e.quantity).toFixed(2) : '-'}</td>
                        <td className="td-cell text-right tabular-nums">{e.taxableAmount ? formatINR(e.taxableAmount) : '-'}</td>
                        <td className="td-cell text-right tabular-nums">{e.gstAmount ? formatINR(e.gstAmount) : '-'}</td>
                        <td className="td-cell text-right font-semibold tabular-nums text-[#0F2C59]">
                          {isCompany ? (e.debit ? formatINR(e.debit) : '-') : (e.credit ? formatINR(e.credit) : '-')}
                        </td>
                        <td className="td-cell text-right font-semibold tabular-nums text-emerald-700">
                          {isCompany ? (e.credit ? formatINR(e.credit) : '-') : (e.debit ? formatINR(e.debit) : '-')}
                        </td>
                        <td className="td-cell text-right font-bold tabular-nums">{formatINR(e.runningBalance)}</td>
                        <td className="td-cell"><StatusBadge value={e.paymentStatus} /></td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
