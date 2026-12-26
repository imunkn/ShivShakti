import {
  Company,
  Supplier,
  Material,
  SalesChallan,
  SalesChallanItem,
  PurchaseChallan,
  PurchaseChallanItem,
  SalesInvoice,
  Payment,
} from '../models/index.js';
import { asyncHandler } from '../utils/apiError.js';
import { parseDateRange } from '../utils/sanitize.js';

export const getDashboardSummary = asyncHandler(async (req, res) => {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);

  const customRange = parseDateRange(req.query.fromDate, req.query.toDate);
  const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1, 0, 0, 0, 0);

  const [
    salesTodayAgg,
    salesMonthAgg,
    salesTotalAgg,
    receivedAgg,
    purchaseTodayAgg,
    purchaseMonthAgg,
    purchaseTotalAgg,
    paidAgg,
    companyCount,
    supplierCount,
    materialCount,
    salesChallanCount,
    purchaseChallanCount,
    unbilledChallanCount,
    overdueInvoicesCount,
    overduePurchasesCount,
    openingCompaniesAgg,
    openingSuppliersAgg,
    monthlySalesAgg,
    monthlyPurchasesAgg,
    monthlyPaymentsAgg,
    materialSalesAgg,
    supplierPurchasesAgg,
    companySalesAgg,
    projectStatsAgg,
    recentSales,
    recentPurchases,
  ] = await Promise.all([
    SalesChallan.aggregate([
      { $match: { status: 'active', date: { $gte: startOfToday, $lte: endOfToday } } },
      { $group: { _id: null, total: { $sum: '$finalAmount' }, count: { $sum: 1 } } },
    ]),
    SalesChallan.aggregate([
      { $match: { status: 'active', date: { $gte: startOfMonth } } },
      { $group: { _id: null, total: { $sum: '$finalAmount' }, margin: { $sum: '$grossMargin' } } },
    ]),
    SalesChallan.aggregate([
      { $match: { status: 'active', ...(customRange ? { date: customRange } : {}) } },
      { $group: { _id: null, total: { $sum: '$finalAmount' }, margin: { $sum: '$grossMargin' } } },
    ]),
    Payment.aggregate([
      { $match: { status: 'active', direction: 'receive', ...(customRange ? { date: customRange } : {}) } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]),
    PurchaseChallan.aggregate([
      { $match: { status: 'active', date: { $gte: startOfToday, $lte: endOfToday } } },
      { $group: { _id: null, total: { $sum: '$finalAmount' }, count: { $sum: 1 } } },
    ]),
    PurchaseChallan.aggregate([
      { $match: { status: 'active', date: { $gte: startOfMonth } } },
      { $group: { _id: null, total: { $sum: '$finalAmount' } } },
    ]),
    PurchaseChallan.aggregate([
      { $match: { status: 'active', ...(customRange ? { date: customRange } : {}) } },
      { $group: { _id: null, total: { $sum: '$finalAmount' } } },
    ]),
    Payment.aggregate([
      { $match: { status: 'active', direction: 'make', ...(customRange ? { date: customRange } : {}) } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]),
    Company.countDocuments({ isActive: true }),
    Supplier.countDocuments({ isActive: true }),
    Material.countDocuments({ isActive: true }),
    SalesChallan.countDocuments({ status: 'active' }),
    PurchaseChallan.countDocuments({ status: 'active' }),
    SalesChallan.countDocuments({ status: 'active', billingStatus: 'unbilled' }),
    SalesInvoice.countDocuments({ status: 'active', paymentStatus: { $in: ['unpaid', 'partial', 'overdue'] }, dueDate: { $lt: now } }),
    PurchaseChallan.countDocuments({ status: 'active', paymentStatus: { $in: ['unpaid', 'partial', 'overdue'] }, dueDate: { $lt: now, $ne: null } }),
    Company.aggregate([{ $group: { _id: null, total: { $sum: '$openingBalance' } } }]),
    Supplier.aggregate([{ $group: { _id: null, total: { $sum: '$openingBalance' } } }]),
    SalesChallan.aggregate([
      { $match: { status: 'active', date: customRange || { $gte: sixMonthsAgo } } },
      {
        $group: {
          _id: { year: { $year: '$date' }, month: { $month: '$date' } },
          sales: { $sum: '$finalAmount' },
          margin: { $sum: '$grossMargin' },
        },
      },
      { $sort: { '_id.year': 1, '_id.month': 1 } },
    ]),
    PurchaseChallan.aggregate([
      { $match: { status: 'active', date: customRange || { $gte: sixMonthsAgo } } },
      {
        $group: {
          _id: { year: { $year: '$date' }, month: { $month: '$date' } },
          purchases: { $sum: '$finalAmount' },
        },
      },
      { $sort: { '_id.year': 1, '_id.month': 1 } },
    ]),
    Payment.aggregate([
      { $match: { status: 'active', date: customRange || { $gte: sixMonthsAgo } } },
      {
        $group: {
          _id: { year: { $year: '$date' }, month: { $month: '$date' }, direction: '$direction' },
          amount: { $sum: '$amount' },
        },
      },
    ]),
    SalesChallanItem.aggregate([
      { $match: { status: 'active', ...(customRange ? { date: customRange } : {}) } },
      { $group: { _id: '$material', sales: { $sum: '$salesTotal' }, qty: { $sum: '$salesQuantity' } } },
      { $sort: { sales: -1 } },
      { $limit: 8 },
      { $lookup: { from: 'materials', localField: '_id', foreignField: '_id', as: 'material' } },
      { $unwind: { path: '$material', preserveNullAndEmptyArrays: true } },
      { $project: { name: { $ifNull: ['$material.materialName', 'Unknown'] }, sales: 1, qty: 1 } },
    ]),
    PurchaseChallan.aggregate([
      { $match: { status: 'active', ...(customRange ? { date: customRange } : {}) } },
      { $group: { _id: '$supplier', total: { $sum: '$finalAmount' }, count: { $sum: 1 } } },
      { $sort: { total: -1 } },
      { $limit: 8 },
      { $lookup: { from: 'suppliers', localField: '_id', foreignField: '_id', as: 'supplier' } },
      { $unwind: { path: '$supplier', preserveNullAndEmptyArrays: true } },
      { $project: { name: { $ifNull: ['$supplier.supplierName', 'Unknown'] }, total: 1, count: 1 } },
    ]),
    SalesChallan.aggregate([
      { $match: { status: 'active', ...(customRange ? { date: customRange } : {}) } },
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
    ]),
    SalesChallan.aggregate([
      { $match: { status: 'active', ...(customRange ? { date: customRange } : {}) } },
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
    ]),
    SalesChallan.find({ status: 'active' })
      .populate('company', 'companyName')
      .populate('project', 'projectName')
      .sort({ date: -1, createdAt: -1 })
      .limit(6)
      .lean(),
    PurchaseChallan.find({ status: 'active' })
      .populate('supplier', 'supplierName')
      .sort({ date: -1, createdAt: -1 })
      .limit(6)
      .lean(),
  ]);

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

  for (const row of monthlySalesAgg) {
    const e = ensureMonth(row._id.year, row._id.month);
    e.sales = Number(row.sales.toFixed(2));
    e.margin = Number((row.margin || 0).toFixed(2));
  }
  for (const row of monthlyPurchasesAgg) {
    const e = ensureMonth(row._id.year, row._id.month);
    e.purchases = Number(row.purchases.toFixed(2));
  }
  for (const row of monthlyPaymentsAgg) {
    const e = ensureMonth(row._id.year, row._id.month);
    if (row._id.direction === 'receive') e.received = Number(row.amount.toFixed(2));
    if (row._id.direction === 'make') e.paid = Number(row.amount.toFixed(2));
  }

  const totalSales = Number((salesTotalAgg[0]?.total || 0).toFixed(2));
  const totalReceived = Number((receivedAgg[0]?.total || 0).toFixed(2));
  const openingReceivables = Number((openingCompaniesAgg[0]?.total || 0).toFixed(2));
  const outstandingReceivables = Math.max(0, Number((totalSales + openingReceivables - totalReceived).toFixed(2)));

  const totalPurchases = Number((purchaseTotalAgg[0]?.total || 0).toFixed(2));
  const totalPaid = Number((paidAgg[0]?.total || 0).toFixed(2));
  const openingPayables = Number((openingSuppliersAgg[0]?.total || 0).toFixed(2));
  const outstandingPayables = Math.max(0, Number((totalPurchases + openingPayables - totalPaid).toFixed(2)));

  const [pendingSalesPaymentsCount, pendingPurchasePaymentsCount] = await Promise.all([
    SalesChallan.countDocuments({ status: 'active', paymentStatus: { $in: ['unpaid', 'partial', 'overdue'] } }),
    PurchaseChallan.countDocuments({ status: 'active', paymentStatus: { $in: ['unpaid', 'partial', 'overdue'] } }),
  ]);

  res.json({
    success: true,
    data: {
      salesOverview: {
        todaySales: Number((salesTodayAgg[0]?.total || 0).toFixed(2)),
        todayChallans: salesTodayAgg[0]?.count || 0,
        monthlySales: Number((salesMonthAgg[0]?.total || 0).toFixed(2)),
        monthlyMargin: Number((salesMonthAgg[0]?.margin || 0).toFixed(2)),
        totalSales,
        totalMargin: Number((salesTotalAgg[0]?.margin || 0).toFixed(2)),
        amountReceived: totalReceived,
        outstandingReceivables,
      },
      purchaseOverview: {
        todayPurchases: Number((purchaseTodayAgg[0]?.total || 0).toFixed(2)),
        todayChallans: purchaseTodayAgg[0]?.count || 0,
        monthlyPurchases: Number((purchaseMonthAgg[0]?.total || 0).toFixed(2)),
        totalPurchases,
        amountPaid: totalPaid,
        outstandingPayables,
      },
      businessOverview: {
        totalCompanies: companyCount,
        totalSuppliers: supplierCount,
        totalMaterials: materialCount,
        salesChallans: salesChallanCount,
        purchaseChallans: purchaseChallanCount,
        unbilledChallans: unbilledChallanCount,
        pendingPayments: pendingSalesPaymentsCount + pendingPurchasePaymentsCount,
        overduePayments: overdueInvoicesCount + overduePurchasesCount,
      },
      charts: {
        monthlyTrend: Array.from(monthlyMap.values()).sort((a, b) => a.key.localeCompare(b.key)),
        materialWiseSales: materialSalesAgg,
        supplierWisePurchases: supplierPurchasesAgg,
        companyWiseSales: companySalesAgg,
        projectWiseTransactions: projectStatsAgg,
        outstandingComparison: [
          { name: 'Receivables', value: outstandingReceivables },
          { name: 'Payables', value: outstandingPayables },
        ],
      },
      recentSales,
      recentPurchases,
    },
  });
});
