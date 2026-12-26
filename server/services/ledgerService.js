import Decimal from 'decimal.js';
import {
  Company,
  Supplier,
  SalesChallan,
  SalesChallanItem,
  SalesInvoice,
  PurchaseChallan,
  PurchaseChallanItem,
  Payment,
} from '../models/index.js';
import { parseDateRange } from '../utils/sanitize.js';

const d = (v) => new Decimal(Number(v) || 0);

/**
 * Computes Company Ledger including opening balance, challans, invoices, payments,
 * running balance, and summary totals.
 */
export async function getCompanyLedger(companyId, { fromDate, toDate } = {}) {
  const company = await Company.findById(companyId).lean();
  if (!company) return null;

  const dateFilter = parseDateRange(fromDate, toDate);
  const challanQuery = { company: companyId, status: 'active' };
  const invoiceQuery = { company: companyId, status: 'active' };
  const paymentQuery = { company: companyId, direction: 'receive', status: 'active' };

  if (dateFilter) {
    challanQuery.date = dateFilter;
    invoiceQuery.invoiceDate = dateFilter;
    paymentQuery.date = dateFilter;
  }

  // Opening balance adjustment prior to fromDate
  let openingBalance = d(company.openingBalance);
  if (fromDate) {
    const beforeDate = { $lt: new Date(new Date(fromDate).setHours(0, 0, 0, 0)) };
    const [prevSales, prevPayments] = await Promise.all([
      SalesChallan.aggregate([
        { $match: { company: company._id, status: 'active', date: beforeDate } },
        { $group: { _id: null, total: { $sum: '$finalAmount' } } },
      ]),
      Payment.aggregate([
        { $match: { company: company._id, direction: 'receive', status: 'active', date: beforeDate } },
        { $group: { _id: null, total: { $sum: '$amount' } } },
      ]),
    ]);
    openingBalance = openingBalance
      .plus(prevSales[0]?.total || 0)
      .minus(prevPayments[0]?.total || 0);
  }

  const [challans, invoices, payments] = await Promise.all([
    SalesChallan.find(challanQuery).populate('project', 'projectName').sort({ date: 1, createdAt: 1 }).lean(),
    SalesInvoice.find(invoiceQuery).lean(),
    Payment.find(paymentQuery).sort({ date: 1, createdAt: 1 }).lean(),
  ]);

  const challanIds = challans.map((c) => c._id);
  const items = challanIds.length
    ? await SalesChallanItem.find({ salesChallan: { $in: challanIds }, status: 'active' })
        .populate('material', 'materialName')
        .lean()
    : [];

  const itemsByChallan = new Map();
  for (const item of items) {
    const key = String(item.salesChallan);
    if (!itemsByChallan.has(key)) itemsByChallan.set(key, []);
    itemsByChallan.get(key).push(item);
  }

  const entries = [];

  for (const c of challans) {
    const cItems = itemsByChallan.get(String(c._id)) || [];
    const materialText = cItems.map((i) => i.material?.materialName).filter(Boolean).join(', ') || '-';
    const avgRate = cItems.length === 1 ? cItems[0].sellingRate : null;
    entries.push({
      entryType: 'sale',
      id: c._id,
      date: c.date,
      challanNumber: c.challanNumber,
      invoiceNumber: c.invoiceNumber || '-',
      vehicleNumber: c.vehicleNumber,
      projectName: c.project?.projectName || c.projectNameManual || '-',
      material: materialText,
      quantity: c.totalQuantity,
      rate: avgRate,
      taxableAmount: c.taxableAmount,
      discountAmount: c.discountAmount,
      gstAmount: c.gstAmount,
      debit: c.finalAmount,
      credit: 0,
      paymentStatus: c.paymentStatus,
      billingStatus: c.billingStatus,
      remarks: c.remarks || '',
    });
  }

  for (const p of payments) {
    entries.push({
      entryType: 'payment',
      id: p._id,
      date: p.date,
      challanNumber: '-',
      invoiceNumber: p.paymentNumber,
      vehicleNumber: '-',
      projectName: '-',
      material: `Payment (${p.mode?.replace('_', ' ').toUpperCase()})`,
      quantity: null,
      rate: null,
      taxableAmount: 0,
      discountAmount: 0,
      gstAmount: 0,
      debit: 0,
      credit: p.amount,
      paymentStatus: 'paid',
      billingStatus: '-',
      remarks: [p.referenceNumber ? `Ref: ${p.referenceNumber}` : '', p.remarks].filter(Boolean).join(' • '),
    });
  }

  entries.sort((a, b) => new Date(a.date) - new Date(b.date));

  let running = openingBalance;
  let totalSales = new Decimal(0);
  let totalReceived = new Decimal(0);
  const rows = entries.map((e) => {
    totalSales = totalSales.plus(e.debit);
    totalReceived = totalReceived.plus(e.credit);
    running = running.plus(e.debit).minus(e.credit);
    return {
      ...e,
      runningBalance: running.toDecimalPlaces(2).toNumber(),
    };
  });

  const totalBilled = invoices.reduce((s, inv) => s.plus(inv.finalAmount || 0), new Decimal(0));
  const outstanding = Decimal.max(0, running);

  return {
    company,
    summary: {
      openingBalance: openingBalance.toDecimalPlaces(2).toNumber(),
      totalSales: totalSales.toDecimalPlaces(2).toNumber(),
      totalBilled: totalBilled.toDecimalPlaces(2).toNumber(),
      totalReceived: totalReceived.toDecimalPlaces(2).toNumber(),
      outstanding: outstanding.toDecimalPlaces(2).toNumber(),
      closingBalance: running.toDecimalPlaces(2).toNumber(),
    },
    entries: rows,
  };
}

/**
 * Computes Supplier Ledger including opening balance, purchases (linked & independent),
 * payments made, running balance, and summary totals.
 */
export async function getSupplierLedger(supplierId, { fromDate, toDate } = {}) {
  const supplier = await Supplier.findById(supplierId).lean();
  if (!supplier) return null;

  const dateFilter = parseDateRange(fromDate, toDate);
  const purchaseQuery = { supplier: supplierId, status: 'active' };
  const paymentQuery = { supplier: supplierId, direction: 'make', status: 'active' };

  if (dateFilter) {
    purchaseQuery.date = dateFilter;
    paymentQuery.date = dateFilter;
  }

  let openingBalance = d(supplier.openingBalance);
  if (fromDate) {
    const beforeDate = { $lt: new Date(new Date(fromDate).setHours(0, 0, 0, 0)) };
    const [prevPurch, prevPayments] = await Promise.all([
      PurchaseChallan.aggregate([
        { $match: { supplier: supplier._id, status: 'active', date: beforeDate } },
        { $group: { _id: null, total: { $sum: '$finalAmount' } } },
      ]),
      Payment.aggregate([
        { $match: { supplier: supplier._id, direction: 'make', status: 'active', date: beforeDate } },
        { $group: { _id: null, total: { $sum: '$amount' } } },
      ]),
    ]);
    openingBalance = openingBalance
      .plus(prevPurch[0]?.total || 0)
      .minus(prevPayments[0]?.total || 0);
  }

  const [purchases, payments] = await Promise.all([
    PurchaseChallan.find(purchaseQuery)
      .populate('project', 'projectName')
      .populate('linkedSalesChallans', 'challanNumber')
      .populate('linkedCompanies', 'companyName')
      .sort({ date: 1, createdAt: 1 })
      .lean(),
    Payment.find(paymentQuery).sort({ date: 1, createdAt: 1 }).lean(),
  ]);

  const pIds = purchases.map((p) => p._id);
  const items = pIds.length
    ? await PurchaseChallanItem.find({ purchaseChallan: { $in: pIds }, status: 'active' })
        .populate('material', 'materialName')
        .lean()
    : [];

  const itemsByPurchase = new Map();
  for (const item of items) {
    const key = String(item.purchaseChallan);
    if (!itemsByPurchase.has(key)) itemsByPurchase.set(key, []);
    itemsByPurchase.get(key).push(item);
  }

  const entries = [];

  for (const p of purchases) {
    const pItems = itemsByPurchase.get(String(p._id)) || [];
    const materialText = pItems.map((i) => i.material?.materialName).filter(Boolean).join(', ') || '-';
    const avgRate = pItems.length === 1 ? pItems[0].purchaseRate : null;
    entries.push({
      entryType: 'purchase',
      id: p._id,
      date: p.date,
      challanNumber: p.challanNumber,
      vehicleNumber: p.vehicleNumber || '-',
      linkedSalesChallan: (p.linkedSalesChallans || []).map((s) => s.challanNumber).join(', ') || '-',
      companyName: (p.linkedCompanies || []).map((c) => c.companyName).join(', ') || '-',
      projectName: p.project?.projectName || p.projectNameManual || '-',
      material: materialText,
      quantity: p.totalQuantity,
      rate: avgRate,
      taxableAmount: p.taxableAmount,
      discountAmount: p.discountAmount,
      gstAmount: p.gstAmount,
      credit: p.finalAmount, // Payable increases
      debit: 0,
      paymentStatus: p.paymentStatus,
      sourceType: p.sourceType,
      remarks: p.remarks || '',
    });
  }

  for (const pay of payments) {
    entries.push({
      entryType: 'payment',
      id: pay._id,
      date: pay.date,
      challanNumber: pay.paymentNumber,
      vehicleNumber: '-',
      linkedSalesChallan: '-',
      companyName: '-',
      projectName: '-',
      material: `Payment Made (${pay.mode?.replace('_', ' ').toUpperCase()})`,
      quantity: null,
      rate: null,
      taxableAmount: 0,
      discountAmount: 0,
      gstAmount: 0,
      credit: 0,
      debit: pay.amount, // Payable decreases
      paymentStatus: 'paid',
      sourceType: 'payment',
      remarks: [pay.referenceNumber ? `Ref: ${pay.referenceNumber}` : '', pay.remarks].filter(Boolean).join(' • '),
    });
  }

  entries.sort((a, b) => new Date(a.date) - new Date(b.date));

  let running = openingBalance;
  let totalPurchases = new Decimal(0);
  let totalPaid = new Decimal(0);
  const rows = entries.map((e) => {
    totalPurchases = totalPurchases.plus(e.credit);
    totalPaid = totalPaid.plus(e.debit);
    running = running.plus(e.credit).minus(e.debit);
    return {
      ...e,
      runningBalance: running.toDecimalPlaces(2).toNumber(),
    };
  });

  return {
    supplier,
    summary: {
      openingBalance: openingBalance.toDecimalPlaces(2).toNumber(),
      totalPurchases: totalPurchases.toDecimalPlaces(2).toNumber(),
      totalPaid: totalPaid.toDecimalPlaces(2).toNumber(),
      outstandingPayable: Decimal.max(0, running).toDecimalPlaces(2).toNumber(),
      closingBalance: running.toDecimalPlaces(2).toNumber(),
    },
    entries: rows,
  };
}
