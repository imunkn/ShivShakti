import { useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from 'recharts';
import toast from 'react-hot-toast';
import { api, getApiError } from '../services/api';
import { formatINR, toQueryString } from '../utils/format';
import { PageHeader, LoadingState, EmptyState, StatusBadge } from '../components/UI';

const TABS = [
  { key: 'material', label: 'Material Analysis' },
  { key: 'supplier', label: 'Supplier Analysis' },
  { key: 'company', label: 'Company Analysis' },
  { key: 'project', label: 'Project Analysis' },
  { key: 'vehicle', label: 'Vehicle Analysis' },
  { key: 'profitability', label: 'Profitability' },
];

export default function AnalyticsPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'material';
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get(`/analytics${toQueryString({ dimension: tab, fromDate, toDate })}`);
      setData(res.data.data);
    } catch (err) {
      toast.error(getApiError(err));
    } finally {
      setLoading(false);
    }
  }, [tab, fromDate, toDate]);

  useEffect(() => { load(); }, [load]);

  const rows = data?.rows || [];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Grouping, Analytics & Profitability"
        subtitle="Compare purchase vs selling rates, party-wise volume, vehicle movement, and realized vs estimated margins."
        actions={
          <>
            <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="input-field w-auto text-xs" />
            <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="input-field w-auto text-xs" />
          </>
        }
      />

      <div className="flex flex-wrap gap-1.5 bg-white p-1.5 rounded-lg border border-slate-200">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setParams({ tab: t.key })}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
              tab === t.key ? 'bg-[#0F2C59] text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? <div className="card"><LoadingState /></div> : rows.length === 0 ? <div className="card"><EmptyState title="No analytics data for this period" /></div> : (
        <>
          {tab === 'profitability' && (data?.byCosting || []).length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {data.byCosting.map((c) => (
                <div key={c._id} className="card p-4">
                  <div className="flex items-center justify-between mb-2">
                    <StatusBadge value={c._id} label={c._id === 'actual_linked' ? 'Realized (Linked Cost)' : c._id === 'weighted_average' ? 'Estimated (Weighted Avg)' : 'Estimated (Manual)'} />
                    <span className="text-[11px] text-slate-500">{c.items} item(s)</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs mt-2">
                    <div><span className="text-slate-500 block">Sales Value</span><strong className="text-[#0F2C59]">{formatINR(c.salesTaxable)}</strong></div>
                    <div><span className="text-slate-500 block">Cost Value</span><strong>{formatINR(c.purchaseTaxable)}</strong></div>
                    <div><span className="text-slate-500 block">Gross Margin</span><strong className="text-emerald-700">{formatINR(c.grossMargin)}</strong></div>
                    <div><span className="text-slate-500 block">Net Contrib.</span><strong className="text-[#F26419]">{formatINR(c.netContribution)}</strong></div>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="card p-4">
            <h3 className="text-sm font-bold text-[#0F172A] mb-3">{TABS.find((t) => t.key === tab)?.label} Overview</h3>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={rows.slice(0, 12)}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#64748B' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                  <Tooltip formatter={(val) => formatINR(val, 0)} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  {tab === 'material' && (
                    <>
                      <Bar dataKey="salesTotal" name="Sales" fill="#0F2C59" />
                      <Bar dataKey="purchaseTotal" name="Purchases" fill="#F26419" />
                    </>
                  )}
                  {tab === 'supplier' && <Bar dataKey="total" name="Purchases" fill="#F26419" />}
                  {tab === 'company' && <Bar dataKey="total" name="Sales" fill="#0F2C59" />}
                  {tab === 'project' && (
                    <>
                      <Bar dataKey="salesTotal" name="Sales" fill="#0F2C59" />
                      <Bar dataKey="grossMargin" name="Gross Margin" fill="#10B981" />
                    </>
                  )}
                  {tab === 'vehicle' && <Bar dataKey="salesTotal" name="Sales Value" fill="#0F2C59" />}
                  {tab === 'profitability' && (
                    <>
                      <Bar dataKey="salesValue" name="Sales Value" fill="#0F2C59" />
                      <Bar dataKey="purchaseValue" name="Purchase Cost" fill="#F26419" />
                      <Bar dataKey="netContribution" name="Net Contribution" fill="#10B981" />
                    </>
                  )}
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr>
                    <th className="th-cell">Name</th>
                    {tab === 'material' && (
                      <>
                        <th className="th-cell text-right">Buy Qty</th>
                        <th className="th-cell text-right">Sale Qty</th>
                        <th className="th-cell text-right">Avg Buy Rate</th>
                        <th className="th-cell text-right">Avg Sale Rate</th>
                        <th className="th-cell text-right">Rate Spread</th>
                        <th className="th-cell text-right">Sales Total</th>
                        <th className="th-cell text-right">Gross Margin</th>
                      </>
                    )}
                    {tab === 'supplier' && (
                      <>
                        <th className="th-cell text-right">Challans</th>
                        <th className="th-cell text-right">Total Qty</th>
                        <th className="th-cell text-right">Avg Rate</th>
                        <th className="th-cell text-right">Purchases</th>
                        <th className="th-cell text-right">Linked Sales</th>
                        <th className="th-cell text-right">Margin</th>
                      </>
                    )}
                    {tab === 'company' && (
                      <>
                        <th className="th-cell text-right">Challans</th>
                        <th className="th-cell text-right">Total Qty</th>
                        <th className="th-cell text-right">Sales Total</th>
                        <th className="th-cell text-right">Paid</th>
                        <th className="th-cell text-right">Outstanding</th>
                        <th className="th-cell text-right">Gross Margin</th>
                      </>
                    )}
                    {tab === 'project' && (
                      <>
                        <th className="th-cell text-right">Challans</th>
                        <th className="th-cell text-right">Qty</th>
                        <th className="th-cell text-right">Cost</th>
                        <th className="th-cell text-right">Sales Total</th>
                        <th className="th-cell text-right">Gross Margin</th>
                        <th className="th-cell text-right">Net Contrib.</th>
                      </>
                    )}
                    {tab === 'vehicle' && (
                      <>
                        <th className="th-cell text-right">Trips</th>
                        <th className="th-cell text-right">Total Qty</th>
                        <th className="th-cell text-right">Freight</th>
                        <th className="th-cell text-right">Sales Total</th>
                        <th className="th-cell text-right">Margin</th>
                      </>
                    )}
                    {tab === 'profitability' && (
                      <>
                        <th className="th-cell text-right">Buy Qty</th>
                        <th className="th-cell text-right">Sale Qty</th>
                        <th className="th-cell text-right">Purchase Val</th>
                        <th className="th-cell text-right">Sales Val</th>
                        <th className="th-cell text-right">Freight+Other</th>
                        <th className="th-cell text-right">Gross Margin</th>
                        <th className="th-cell text-right">Net Contrib.</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={i} className="hover:bg-slate-50">
                      <td className="td-cell font-semibold text-[#0F2C59]">{r.name}</td>
                      {tab === 'material' && (
                        <>
                          <td className="td-cell text-right tabular-nums">{Number(r.purchaseQty).toFixed(2)}</td>
                          <td className="td-cell text-right tabular-nums">{Number(r.salesQty).toFixed(2)}</td>
                          <td className="td-cell text-right tabular-nums">{formatINR(r.avgPurchaseRate)}</td>
                          <td className="td-cell text-right tabular-nums">{formatINR(r.avgSellingRate)}</td>
                          <td className="td-cell text-right tabular-nums">{formatINR(r.rateSpread)}</td>
                          <td className="td-cell text-right font-semibold tabular-nums">{formatINR(r.salesTotal)}</td>
                          <td className="td-cell text-right text-emerald-700 font-bold tabular-nums">{formatINR(r.grossMargin)}</td>
                        </>
                      )}
                      {tab === 'supplier' && (
                        <>
                          <td className="td-cell text-right tabular-nums">{r.count}</td>
                          <td className="td-cell text-right tabular-nums">{Number(r.qty).toFixed(2)}</td>
                          <td className="td-cell text-right tabular-nums">{formatINR(r.avgRate)}</td>
                          <td className="td-cell text-right font-semibold tabular-nums">{formatINR(r.total)}</td>
                          <td className="td-cell text-right tabular-nums">{formatINR(r.salesValue)}</td>
                          <td className="td-cell text-right text-emerald-700 font-bold tabular-nums">{formatINR(r.margin)}</td>
                        </>
                      )}
                      {tab === 'company' && (
                        <>
                          <td className="td-cell text-right tabular-nums">{r.challans}</td>
                          <td className="td-cell text-right tabular-nums">{Number(r.qty).toFixed(2)}</td>
                          <td className="td-cell text-right font-semibold tabular-nums">{formatINR(r.total)}</td>
                          <td className="td-cell text-right text-emerald-700 tabular-nums">{formatINR(r.paid)}</td>
                          <td className="td-cell text-right text-[#F26419] tabular-nums">{formatINR(r.outstanding)}</td>
                          <td className="td-cell text-right font-bold tabular-nums">{formatINR(r.grossMargin)}</td>
                        </>
                      )}
                      {tab === 'project' && (
                        <>
                          <td className="td-cell text-right tabular-nums">{r.challans}</td>
                          <td className="td-cell text-right tabular-nums">{Number(r.qty).toFixed(2)}</td>
                          <td className="td-cell text-right tabular-nums">{formatINR(r.purchaseTaxable)}</td>
                          <td className="td-cell text-right font-semibold tabular-nums">{formatINR(r.salesTotal)}</td>
                          <td className="td-cell text-right text-emerald-700 font-bold tabular-nums">{formatINR(r.grossMargin)}</td>
                          <td className="td-cell text-right font-bold tabular-nums">{formatINR(r.netContribution)}</td>
                        </>
                      )}
                      {tab === 'vehicle' && (
                        <>
                          <td className="td-cell text-right tabular-nums">{r.trips}</td>
                          <td className="td-cell text-right tabular-nums">{Number(r.qty).toFixed(2)}</td>
                          <td className="td-cell text-right tabular-nums">{formatINR(r.freight)}</td>
                          <td className="td-cell text-right font-semibold tabular-nums">{formatINR(r.salesTotal)}</td>
                          <td className="td-cell text-right text-emerald-700 font-bold tabular-nums">{formatINR(r.grossMargin)}</td>
                        </>
                      )}
                      {tab === 'profitability' && (
                        <>
                          <td className="td-cell text-right tabular-nums">{Number(r.purchaseQty).toFixed(2)}</td>
                          <td className="td-cell text-right tabular-nums">{Number(r.salesQty).toFixed(2)}</td>
                          <td className="td-cell text-right tabular-nums">{formatINR(r.purchaseValue)}</td>
                          <td className="td-cell text-right font-semibold tabular-nums">{formatINR(r.salesValue)}</td>
                          <td className="td-cell text-right tabular-nums">{formatINR((r.freight || 0) + (r.otherCosts || 0))}</td>
                          <td className="td-cell text-right text-emerald-700 font-bold tabular-nums">{formatINR(r.grossMargin)}</td>
                          <td className="td-cell text-right text-[#F26419] font-bold tabular-nums">{formatINR(r.netContribution)}</td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
