import {
  Company,
  Supplier,
  Material,
  SalesChallan,
  SalesChallanItem,
  PurchaseChallan,
  SalesInvoice,
  Payment,
} from '../models/index.js';
import { asyncHandler } from '../utils/apiError.js';
import { parseDateRange } from '../utils/sanitize.js';

// Short-lived in-memory cache (per serverless instance) invalidated on any mutating API call
const DASHBOARD_CACHE_TTL_MS = 20_000;
const dashboardCache = new Map();

export function invalidateDashboardCache() {
  dashboardCache.clear();
}

export const getDashboardSummary = asyncHandler(async (req, res) => {
  const cacheKey = `${req.query.fromDate || ''}|${req.query.toDate || ''}`;
  const cached = dashboardCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return res.json({ success: true, data: cached.data, cached: true });
  }

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);

  const customRange = parseDateRange(req.query.fromDate, req.query.toDate);
  const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1, 0, 0, 0, 0);
  const dateFilter = customRange ? { date: customRange } : {};

  // Consolidated $facet aggregations cut DB round-trips from 28 down to 11
  const [
    salesFacet,
    purchaseFacet,
    paymentFacet,
    materialSalesAgg,
    companyCount,
    supplierCount,
    materialCount,
    overdueInvoicesCount,
    overduePurchasesCount,
    openingCompaniesAgg,
    openingSuppliersAgg,
    recentSales,
    recentPurchases,
  ] = await Promise.all([
    SalesChallan.aggregate([
      { $match: { status: 'active' } },
      {
        $facet: {
          today: [
            { $match: { date: { $gte: startOfToday, $lte: endOfToday } } },
            { $group: { _id: null, total: { $sum: '$finalAmount' }, count: { $sum: 1 } } },
          ],
          month: [
            { $match: { date: { $gte: startOfMonth } } },
            { $group: { _id: null, total: { $sum: '$finalAmount' }, margin: { $sum: '$grossMargin' } } },
          ],
          total: [
            ...(customRange ? [{ $match: { date: customRange } }] : []),
            { $group: { _id: null, total: { $sum: '$finalAmount' }, margin: { $sum: '$grossMargin' }, count: { $sum: 1 } } },
          ],
          counts: [
            {
              $group: {
                _id: null,
                all: { $sum: 1 },
                unbilled: { $sum: { $cond: [{ $eq: ['$billingStatus', 'unbilled'] }, 1, 0] } },
                pendingPay: { $sum: { $cond: [{ $in: ['$paymentStatus', ['unpaid', 'partial', 'overdue']] }, 1, 0] } },
              },
            },
          ],
          monthlyTrend: [
            { $match: { date: customRange || { $gte: sixMonthsAgo } } },
            {
              $group: {
                _id: { year: { $year: '$date' }, month: { $month: '$date' } },
                sales: { $sum: '$finalAmount' },
                margin: { $sum: '$grossMargin' },
              },
            },
            { $sort: { '_id.year': 1, '_id.month': 1 } },
          ],
          companyWise: [
            ...(customRange ? [{ $match: { date: customRange } }] : []),
            { $group: { _id: '$company', total: { $sum: '$finalAmount' }, paid: { $sum: '$paidAmount' } } },
            { $sort: { total: -1 } },
            { $limit: 8 },
            { $lookup: { from: 'companies', localField: '_id', foreignField: '_id', as: 'company' } },
            { $unwind: { path: '$company', preserveNullAndEmptyArrays: true } },
            {
              $project: {
                name: { $ifNull: ['$company.companyName', 'Unknown'] },
                total: 1,
                paid: 1,
                outstanding: { $max: [0, { $subtract: ['$total', '$paid'] }] },
              },
            },
          ],
          projectWise: [
            ...(customRange ? [{ $match: { date: customRange } }] : []),
            {
              $group: {
                _id: { $ifNull: ['$project', '$projectNameManual'] },
                sales: { $sum: '$finalAmount' },
                margin: { $sum: '$grossMargin' },
                count: { $sum: 1 },
              },
            },
            { $sort: { sales: -1 } },
            { $limit: 8 },
            { $lookup: { from: 'projects', localField: '_id', foreignField: '_id', as: 'project' } },
            { $unwind: { path: '$project', preserveNullAndEmptyArrays: true } },
            {
              $project: {
                name: {
                  $cond: [
                    { $ifNull: ['$project.projectName', false] },
                    '$project.projectName',
                    { $cond: [{ $eq: [{ $type: '$_id' }, 'string'] }, { $cond: [{ $ne: ['$_id', ''] }, '$_id', 'General Supply'] }, 'General Supply'] },
                  ],
                },
                sales: 1,
                margin: 1,
                count: 1,
              },
            },
          ],
        },
      },
    ]),
    PurchaseChallan.aggregate([
      { $match: { status: 'active' } },
      {
        $facet: {
          today: [
            { $match: { date: { $gte: startOfToday, $lte: endOfToday } } },
            { $group: { _id: null, total: { $sum: '$finalAmount' }, count: { $sum: 1 } } },
          ],
          month: [
            { $match: { date: { $gte: startOfMonth } } },
            { $group: { _id: null, total: { $sum: '$finalAmount' } } },
          ],
          total: [
            ...(customRange ? [{ $match: { date: customRange } }] : []),
            { $group: { _id: null, total: { $sum: '$finalAmount' } } },
          ],
          counts: [
            {
              $group: {
                _id: null,
                all: { $sum: 1 },
                pendingPay: { $sum: { $cond: [{ $in: ['$paymentStatus', ['unpaid', 'partial', 'overdue']] }, 1, 0] } },
              },
            },
          ],
          monthlyTrend: [
            { $match: { date: customRange || { $gte: sixMonthsAgo } } },
            {
              $group: {
                _id: { year: { $year: '$date' }, month: { $month: '$date' } },
                purchases: { $sum: '$finalAmount' },
              },
            },
            { $sort: { '_id.year': 1, '_id.month': 1 } },
          ],
          supplierWise: [
            ...(customRange ? [{ $match: { date: customRange } }] : []),
            { $group: { _id: '$supplier', total: { $sum: '$finalAmount' }, count: { $sum: 1 } } },
            { $sort: { total: -1 } },
            { $limit: 8 },
            { $lookup: { from: 'suppliers', localField: '_id', foreignField: '_id', as: 'supplier' } },
            { $unwind: { path: '$supplier', preserveNullAndEmptyArrays: true } },
            { $project: { name: { $ifNull: ['$supplier.supplierName', 'Unknown'] }, total: 1, count: 1 } },
          ],
        },
      },
    ]),
    Payment.aggregate([
      { $match: { status: 'active' } },
      {
        $facet: {
          totals: [
            ...(customRange ? [{ $match: { date: customRange } }] : []),
            { $group: { _id: '$direction', total: { $sum: '$amount' } } },
          ],
          monthlyTrend: [
            { $match: { date: customRange || { $gte: sixMonthsAgo } } },
            {
              $group: {
                _id: { year: { $year: '$date' }, month: { $month: '$date' }, direction: '$direction' },
                amount: { $sum: '$amount' },
              },
            },
          ],
        },
      },
    ]),
    SalesChallanItem.aggregate([
      { $match: { status: 'active', ...dateFilter } },
      { $group: { _id: '$material', sales: { $sum: '$salesTotal' }, qty: { $sum: '$salesQuantity' } } },
      { $sort: { sales: -1 } },
      { $limit: 8 },
      { $lookup: { from: 'materials', localField: '_id', foreignField: '_id', as: 'material' } },
      { $unwind: { path: '$material', preserveNullAndEmptyArrays: true } },
      { $project: { name: { $ifNull: ['$material.materialName', 'Unknown'] }, sales: 1, qty: 1 } },
    ]),
    Company.countDocuments({ isActive: true }),
    Supplier.countDocuments({ isActive: true }),
    Material.countDocuments({ isActive: true }),
    SalesInvoice.countDocuments({ status: 'active', paymentStatus: { $in: ['unpaid', 'partial', 'overdue'] }, dueDate: { $lt: now } }),
    PurchaseChallan.countDocuments({ status: 'active', paymentStatus: { $in: ['unpaid', 'partial', 'overdue'] }, dueDate: { $lt: now, $ne: null } }),
    Company.aggregate([{ $group: { _id: null, total: { $sum: '$openingBalance' } } }]),
    Supplier.aggregate([{ $group: { _id: null, total: { $sum: '$openingBalance' } } }]),
    SalesChallan.find({ status: 'active' })
      .select('date challanNumber company project finalAmount billingStatus')
      .populate('company', 'companyName')
      .populate('project', 'projectName')
      .sort({ date: -1, createdAt: -1 })
      .limit(6)
      .lean(),
    PurchaseChallan.find({ status: 'active' })
      .select('date challanNumber supplier finalAmount sourceType')
      .populate('supplier', 'supplierName')
      .sort({ date: -1, createdAt: -1 })
      .limit(6)
      .lean(),
  ]);

  const sF = salesFacet[0] || {};
  const pF = purchaseFacet[0] || {};
  const payF = paymentFacet[0] || {};

  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthlyMap = new Map();

  const ensureMonth = (y, m) => {
    const key = `${y}-${String(m).padStart(2, '0')}`;
    if (!monthlyMap.has(key)) {
      monthlyMap.set(key, {
        key,
        label: `${monthNames[m - 1]} ${String(y).slice(-2)}`,
        sales: 0,
        purchases: 0,
        received: 0,
        paid: 0,
        margin: 0,
      });
    }
    return monthlyMap.get(key);
  };

  for (const row of sF.monthlyTrend || []) {
    const e = ensureMonth(row._id.year, row._id.month);
    e.sales = Number(row.sales.toFixed(2));
    e.margin = Number((row.margin || 0).toFixed(2));
  }
  for (const row of pF.monthlyTrend || []) {
    const e = ensureMonth(row._id.year, row._id.month);
    e.purchases = Number(row.purchases.toFixed(2));
  }
  for (const row of payF.monthlyTrend || []) {
    const e = ensureMonth(row._id.year, row._id.month);
    if (row._id.direction === 'receive') e.received = Number(row.amount.toFixed(2));
    if (row._id.direction === 'make') e.paid = Number(row.amount.toFixed(2));
  }

  const totalSales = Number((sF.total?.[0]?.total || 0).toFixed(2));
  const totalReceived = Number((payF.totals?.find((t) => t._id === 'receive')?.total || 0).toFixed(2));
  const openingReceivables = Number((openingCompaniesAgg[0]?.total || 0).toFixed(2));
  const outstandingReceivables = Math.max(0, Number((totalSales + openingReceivables - totalReceived).toFixed(2)));

  const totalPurchases = Number((pF.total?.[0]?.total || 0).toFixed(2));
  const totalPaid = Number((payF.totals?.find((t) => t._id === 'make')?.total || 0).toFixed(2));
  const openingPayables = Number((openingSuppliersAgg[0]?.total || 0).toFixed(2));
  const outstandingPayables = Math.max(0, Number((totalPurchases + openingPayables - totalPaid).toFixed(2)));

  const data = {
    salesOverview: {
      todaySales: Number((sF.today?.[0]?.total || 0).toFixed(2)),
      todayChallans: sF.today?.[0]?.count || 0,
      monthlySales: Number((sF.month?.[0]?.total || 0).toFixed(2)),
      monthlyMargin: Number((sF.month?.[0]?.margin || 0).toFixed(2)),
      totalSales,
      totalMargin: Number((sF.total?.[0]?.margin || 0).toFixed(2)),
      amountReceived: totalReceived,
      outstandingReceivables,
    },
    purchaseOverview: {
      todayPurchases: Number((pF.today?.[0]?.total || 0).toFixed(2)),
      todayChallans: pF.today?.[0]?.count || 0,
      monthlyPurchases: Number((pF.month?.[0]?.total || 0).toFixed(2)),
      totalPurchases,
      amountPaid: totalPaid,
      outstandingPayables,
    },
    businessOverview: {
      totalCompanies: companyCount,
      totalSuppliers: supplierCount,
      totalMaterials: materialCount,
      salesChallans: sF.counts?.[0]?.all || 0,
      purchaseChallans: pF.counts?.[0]?.all || 0,
      unbilledChallans: sF.counts?.[0]?.unbilled || 0,
      pendingPayments: (sF.counts?.[0]?.pendingPay || 0) + (pF.counts?.[0]?.pendingPay || 0),
      overduePayments: overdueInvoicesCount + overduePurchasesCount,
    },
    charts: {
      monthlyTrend: Array.from(monthlyMap.values()).sort((a, b) => a.key.localeCompare(b.key)),
      materialWiseSales: materialSalesAgg,
      supplierWisePurchases: pF.supplierWise || [],
      companyWiseSales: sF.companyWise || [],
      projectWiseTransactions: sF.projectWise || [],
      outstandingComparison: [
        { name: 'Receivables', value: outstandingReceivables },
        { name: 'Payables', value: outstandingPayables },
      ],
    },
    recentSales,
    recentPurchases,
  };

  dashboardCache.set(cacheKey, { data, expiresAt: Date.now() + DASHBOARD_CACHE_TTL_MS });
  res.json({ success: true, data });
});
