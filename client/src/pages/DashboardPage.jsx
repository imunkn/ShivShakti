import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  PieChart,
  Pie,
  Cell,
  LineChart,
  Line,
} from 'recharts';
import {
  IndianRupee,
  TrendingUp,
  TrendingDown,
  Building2,
  Truck,
  Package,
  FileText,
  AlertCircle,
  Clock,
  RefreshCw,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { api, getApiError } from '../services/api';
import { formatINR, formatDate, toQueryString } from '../utils/format';
import { PageHeader, StatCard, LoadingState, StatusBadge } from '../components/UI';

const CHART_COLORS = ['#0F2C59', '#F26419', '#3B82F6', '#10B981', '#64748B', '#F59E0B', '#6366F1', '#0EA5E9'];

export default function DashboardPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get(`/dashboard${toQueryString({ fromDate, toDate })}`);
      setData(res.data.data);
    } catch (err) {
      toast.error(getApiError(err, 'Failed to load dashboard data.'));
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  if (loading && !data) return <LoadingState message="Loading accounting dashboard..." />;

  const s = data?.salesOverview || {};
  const p = data?.purchaseOverview || {};
  const b = data?.businessOverview || {};
  const c = data?.charts || {};

  return (
    <div className="space-y-6">
      <PageHeader
        title="Accounting Dashboard"
        subtitle="Real-time sales, purchases, receivables, payables, and material trading analytics."
        actions={
          <>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="input-field w-auto text-xs"
              aria-label="From date"
            />
            <span className="text-xs text-slate-400">to</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="input-field w-auto text-xs"
              aria-label="To date"
            />
            <button type="button" onClick={loadDashboard} className="btn-secondary text-xs py-2">
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </>
        }
      />

      {/* Sales Overview */}
      <section>
        <h2 className="text-xs font-bold uppercase tracking-wider text-[#0F2C59] mb-2.5">Sales Overview</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <StatCard label="Today's Sales" value={formatINR(s.todaySales, 0)} sub={`${s.todayChallans || 0} challan(s)`} icon={TrendingUp} accent="orange" />
          <StatCard label="Monthly Sales" value={formatINR(s.monthlySales, 0)} sub={`Margin: ${formatINR(s.monthlyMargin, 0)}`} icon={IndianRupee} accent="navy" />
          <StatCard label="Total Sales" value={formatINR(s.totalSales, 0)} sub={`Total Margin: ${formatINR(s.totalMargin, 0)}`} icon={TrendingUp} accent="blue" />
          <StatCard label="Amount Received" value={formatINR(s.amountReceived, 0)} sub="Collections recorded" icon={IndianRupee} accent="green" />
          <StatCard label="Outstanding Receivables" value={formatINR(s.outstandingReceivables, 0)} sub="Pending from companies" icon={AlertCircle} accent="red" />
        </div>
      </section>

      {/* Purchase Overview */}
      <section>
        <h2 className="text-xs font-bold uppercase tracking-wider text-[#0F2C59] mb-2.5">Purchase Overview</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <StatCard label="Today's Purchases" value={formatINR(p.todayPurchases, 0)} sub={`${p.todayChallans || 0} challan(s)`} icon={Truck} accent="slate" />
          <StatCard label="Monthly Purchases" value={formatINR(p.monthlyPurchases, 0)} sub="Current month" icon={TrendingDown} accent="navy" />
          <StatCard label="Total Purchases" value={formatINR(p.totalPurchases, 0)} sub="Linked & independent" icon={Truck} accent="blue" />
          <StatCard label="Amount Paid" value={formatINR(p.amountPaid, 0)} sub="Supplier settlements" icon={IndianRupee} accent="green" />
          <StatCard label="Outstanding Payables" value={formatINR(p.outstandingPayables, 0)} sub="Due to suppliers" icon={Clock} accent="orange" />
        </div>
      </section>

      {/* Business Overview Strip */}
      <section className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        {[
          { label: 'Companies', value: b.totalCompanies || 0, icon: Building2, to: '/masters/companies' },
          { label: 'Suppliers', value: b.totalSuppliers || 0, icon: Truck, to: '/masters/suppliers' },
          { label: 'Materials', value: b.totalMaterials || 0, icon: Package, to: '/masters/materials' },
          { label: 'Sales Challans', value: b.salesChallans || 0, icon: FileText, to: '/sales' },
          { label: 'Purchase Challans', value: b.purchaseChallans || 0, icon: FileText, to: '/purchases' },
          { label: 'Unbilled Challans', value: b.unbilledChallans || 0, icon: Clock, to: '/billing' },
          { label: 'Overdue Items', value: b.overduePayments || 0, icon: AlertCircle, to: '/payments/outstanding/receivables' },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <Link key={item.label} to={item.to} className="card p-3 hover:border-[#F26419] transition-colors flex items-center gap-2.5">
              <Icon className="w-4 h-4 text-[#0F2C59] shrink-0" />
              <div className="min-w-0">
                <div className="text-lg font-bold text-[#0F172A] leading-tight tabular-nums">{item.value}</div>
                <div className="text-[10px] font-medium text-[#64748B] truncate">{item.label}</div>
              </div>
            </Link>
          );
        })}
      </section>

      {/* Charts Row 1 */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="card p-4 lg:col-span-2">
          <h3 className="text-sm font-bold text-[#0F172A] mb-3">Monthly Sales vs Purchases</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={c.monthlyTrend || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip formatter={(val) => formatINR(val, 0)} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="sales" name="Sales" fill="#0F2C59" radius={[3, 3, 0, 0]} />
                <Bar dataKey="purchases" name="Purchases" fill="#F26419" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-4">
          <h3 className="text-sm font-bold text-[#0F172A] mb-3">Outstanding Balances</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={c.outstandingComparison || []}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={52}
                  outerRadius={82}
                  paddingAngle={3}
                >
                  {(c.outstandingComparison || []).map((entry, idx) => (
                    <Cell key={entry.name} fill={idx === 0 ? '#0F2C59' : '#F26419'} />
                  ))}
                </Pie>
                <Tooltip formatter={(val) => formatINR(val, 0)} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Charts Row 2 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="card p-4">
          <h3 className="text-sm font-bold text-[#0F172A] mb-3">Payment Collection vs Paid</h3>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={c.monthlyTrend || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip formatter={(val) => formatINR(val, 0)} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line type="monotone" dataKey="received" name="Received" stroke="#10B981" strokeWidth={2.5} dot={{ r: 3 }} />
                <Line type="monotone" dataKey="paid" name="Paid" stroke="#F26419" strokeWidth={2.5} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-4">
          <h3 className="text-sm font-bold text-[#0F172A] mb-3">Material-wise Sales</h3>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={c.materialWiseSales || []} layout="vertical" margin={{ left: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis type="number" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis dataKey="name" type="category" width={100} tick={{ fontSize: 11, fill: '#0F172A' }} />
                <Tooltip formatter={(val) => formatINR(val, 0)} />
                <Bar dataKey="sales" name="Sales Value" radius={[0, 3, 3, 0]}>
                  {(c.materialWiseSales || []).map((_, idx) => (
                    <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Charts Row 3: Company / Supplier / Project */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="card p-4">
          <h3 className="text-sm font-bold text-[#0F172A] mb-3">Top Companies (Sales)</h3>
          <div className="space-y-2.5">
            {(c.companyWiseSales || []).length === 0 ? (
              <p className="text-xs text-slate-400 py-4 text-center">No sales records yet</p>
            ) : (
              (c.companyWiseSales || []).map((row) => (
                <div key={row._id} className="flex items-center justify-between text-xs border-b border-slate-100 pb-2">
                  <span className="font-medium text-[#0F172A] truncate pr-2">{row.name}</span>
                  <span className="font-semibold text-[#0F2C59] tabular-nums shrink-0">{formatINR(row.total, 0)}</span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="card p-4">
          <h3 className="text-sm font-bold text-[#0F172A] mb-3">Top Suppliers (Purchases)</h3>
          <div className="space-y-2.5">
            {(c.supplierWisePurchases || []).length === 0 ? (
              <p className="text-xs text-slate-400 py-4 text-center">No purchase records yet</p>
            ) : (
              (c.supplierWisePurchases || []).map((row) => (
                <div key={row._id} className="flex items-center justify-between text-xs border-b border-slate-100 pb-2">
                  <span className="font-medium text-[#0F172A] truncate pr-2">{row.name}</span>
                  <span className="font-semibold text-[#F26419] tabular-nums shrink-0">{formatINR(row.total, 0)}</span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="card p-4">
          <h3 className="text-sm font-bold text-[#0F172A] mb-3">Project-wise Activity</h3>
          <div className="space-y-2.5">
            {(c.projectWiseTransactions || []).length === 0 ? (
              <p className="text-xs text-slate-400 py-4 text-center">No project transactions yet</p>
            ) : (
              (c.projectWiseTransactions || []).map((row, idx) => (
                <div key={idx} className="flex items-center justify-between text-xs border-b border-slate-100 pb-2">
                  <div className="min-w-0 pr-2">
                    <div className="font-medium text-[#0F172A] truncate">{row.name}</div>
                    <div className="text-[10px] text-slate-400">{row.count} challan(s)</div>
                  </div>
                  <span className="font-semibold text-emerald-700 tabular-nums shrink-0">{formatINR(row.sales, 0)}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Recent Challans */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="card overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#0F172A]">Recent Sales Challans</h3>
            <Link to="/sales" className="text-xs font-medium text-[#F26419] hover:underline">View all</Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className="th-cell">Date</th>
                  <th className="th-cell">Challan</th>
                  <th className="th-cell">Company</th>
                  <th className="th-cell text-right">Amount</th>
                  <th className="th-cell">Status</th>
                </tr>
              </thead>
              <tbody>
                {(data?.recentSales || []).length === 0 ? (
                  <tr><td colSpan={5} className="td-cell text-center text-slate-400 py-6">No recent sales entries.</td></tr>
                ) : (
                  (data?.recentSales || []).map((row) => (
                    <tr key={row._id} className="hover:bg-slate-50">
                      <td className="td-cell text-xs">{formatDate(row.date)}</td>
                      <td className="td-cell text-xs font-semibold text-[#0F2C59]">{row.challanNumber}</td>
                      <td className="td-cell text-xs truncate max-w-[150px]">{row.company?.companyName || '-'}</td>
                      <td className="td-cell text-xs text-right font-semibold tabular-nums">{formatINR(row.finalAmount)}</td>
                      <td className="td-cell"><StatusBadge value={row.billingStatus} /></td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#0F172A]">Recent Purchase Challans</h3>
            <Link to="/purchases" className="text-xs font-medium text-[#F26419] hover:underline">View all</Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className="th-cell">Date</th>
                  <th className="th-cell">Purchase No</th>
                  <th className="th-cell">Supplier</th>
                  <th className="th-cell text-right">Amount</th>
                  <th className="th-cell">Source</th>
                </tr>
              </thead>
              <tbody>
                {(data?.recentPurchases || []).length === 0 ? (
                  <tr><td colSpan={5} className="td-cell text-center text-slate-400 py-6">No recent purchase entries.</td></tr>
                ) : (
                  (data?.recentPurchases || []).map((row) => (
                    <tr key={row._id} className="hover:bg-slate-50">
                      <td className="td-cell text-xs">{formatDate(row.date)}</td>
                      <td className="td-cell text-xs font-semibold text-[#0F2C59]">{row.challanNumber}</td>
                      <td className="td-cell text-xs truncate max-w-[150px]">{row.supplier?.supplierName || '-'}</td>
                      <td className="td-cell text-xs text-right font-semibold tabular-nums">{formatINR(row.finalAmount)}</td>
                      <td className="td-cell"><StatusBadge value={row.sourceType} /></td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
