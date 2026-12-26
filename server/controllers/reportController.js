import {
  SalesChallan,
  SalesChallanItem,
  PurchaseChallan,
  Payment,
  Company,
  Supplier,
  GstConfiguration,
} from '../models/index.js';
import { getCompanyLedger, getSupplierLedger } from '../services/ledgerService.js';
import { ApiError, asyncHandler } from '../utils/apiError.js';
import { parseDateRange } from '../utils/sanitize.js';
import { sendCsvResponse } from '../utils/csvExport.js';
import { sendTablePdf, fmtDate, fmtINR } from '../utils/pdfExport.js';
import { logAudit } from '../utils/audit.js';

export const REPORT_TYPES = [
  'daily-sales',
  'monthly-sales',
  'daily-purchase',
  'monthly-purchase',
  'company-ledger',
  'supplier-ledger',
  'material-wise',
  'project-wise',
  'vehicle-wise',
  'outstanding-receivables',
  'outstanding-payables',
  'payment-collection',
  'payment-made',
  'gst-summary',
  'purchase-vs-sales',
  'profitability',
  'unbilled-challans',
];

async function buildReportData(type, query = {}) {
  const dateRange = parseDateRange(query.fromDate, query.toDate);
  const match = { status: 'active', ...(dateRange ? { date: dateRange } : {}) };
  if (query.company) match.company = query.company;
  if (query.supplier) match.supplier = query.supplier;
  if (query.project) match.project = query.project;
  if (query.vehicleNumber) match.vehicleNumber = query.vehicleNumber.toUpperCase();

  switch (type) {
    case 'daily-sales': {
      const rows = await SalesChallan.find(match)
        .populate('company', 'companyName')
        .populate('project', 'projectName')
        .populate('materials', 'materialName')
        .sort({ date: -1 })
        .lean();
      return {
        title: 'DAILY SALES REPORT',
        columns: [
          { label: 'Date', width: 1, accessor: (r) => fmtDate(r.date) },
          { label: 'Challan No', width: 1.2, key: 'challanNumber' },
          { label: 'Company', width: 1.5, accessor: (r) => r.company?.companyName || '-' },
          { label: 'Project', width: 1.2, accessor: (r) => r.project?.projectName || r.projectNameManual || '-' },
          { label: 'Vehicle', width: 1, key: 'vehicleNumber' },
          { label: 'Qty', width: 0.7, align: 'right', accessor: (r) => Number(r.totalQuantity || 0).toFixed(2) },
          { label: 'Taxable', width: 1, align: 'right', accessor: (r) => Number(r.taxableAmount || 0).toFixed(2) },
          { label: 'GST', width: 0.9, align: 'right', accessor: (r) => Number(r.gstAmount || 0).toFixed(2) },
          { label: 'Total', width: 1.1, align: 'right', accessor: (r) => Number(r.finalAmount || 0).toFixed(2) },
        ],
        rows,
        summaryCards: [
          { label: 'Challans', value: rows.length },
          { label: 'Taxable', value: fmtINR(rows.reduce((s, r) => s + (r.taxableAmount || 0), 0)) },
          { label: 'GST', value: fmtINR(rows.reduce((s, r) => s + (r.gstAmount || 0), 0)) },
          { label: 'Total Sales', value: fmtINR(rows.reduce((s, r) => s + (r.finalAmount || 0), 0)) },
        ],
      };
    }

    case 'monthly-sales': {
      const rows = await SalesChallan.aggregate([
        { $match: match },
        {
          $group: {
            _id: { year: { $year: '$date' }, month: { $month: '$date' } },
            challans: { $sum: 1 },
            qty: { $sum: '$totalQuantity' },
            taxable: { $sum: '$taxableAmount' },
            discount: { $sum: '$discountAmount' },
            gst: { $sum: '$gstAmount' },
            total: { $sum: '$finalAmount' },
            margin: { $sum: '$grossMargin' },
          },
        },
        { $sort: { '_id.year': -1, '_id.month': -1 } },
      ]);
      const formatted = rows.map((r) => ({
        month: `${String(r._id.month).padStart(2, '0')}/${r._id.year}`,
        ...r,
      }));
      return {
        title: 'MONTHLY SALES REPORT',
        columns: [
          { label: 'Month', width: 1, key: 'month' },
          { label: 'Challans', width: 0.8, align: 'right', key: 'challans' },
          { label: 'Total Qty', width: 0.9, align: 'right', accessor: (r) => Number(r.qty || 0).toFixed(2) },
          { label: 'Discount', width: 0.9, align: 'right', accessor: (r) => Number(r.discount || 0).toFixed(2) },
          { label: 'Taxable', width: 1.1, align: 'right', accessor: (r) => Number(r.taxable || 0).toFixed(2) },
          { label: 'GST', width: 1, align: 'right', accessor: (r) => Number(r.gst || 0).toFixed(2) },
          { label: 'Total Sales', width: 1.2, align: 'right', accessor: (r) => Number(r.total || 0).toFixed(2) },
          { label: 'Gross Margin', width: 1.1, align: 'right', accessor: (r) => Number(r.margin || 0).toFixed(2) },
        ],
        rows: formatted,
        summaryCards: [
          { label: 'Months', value: formatted.length },
          { label: 'Total Sales', value: fmtINR(formatted.reduce((s, r) => s + (r.total || 0), 0)) },
          { label: 'Total GST', value: fmtINR(formatted.reduce((s, r) => s + (r.gst || 0), 0)) },
          { label: 'Gross Margin', value: fmtINR(formatted.reduce((s, r) => s + (r.margin || 0), 0)) },
        ],
      };
    }

    case 'daily-purchase': {
      const rows = await PurchaseChallan.find(match)
        .populate('supplier', 'supplierName')
        .populate('project', 'projectName')
        .sort({ date: -1 })
        .lean();
      return {
        title: 'DAILY PURCHASE REPORT',
        columns: [
          { label: 'Date', width: 1, accessor: (r) => fmtDate(r.date) },
          { label: 'Purchase No', width: 1.2, key: 'challanNumber' },
          { label: 'Supplier', width: 1.5, accessor: (r) => r.supplier?.supplierName || '-' },
          { label: 'Vehicle', width: 1, accessor: (r) => r.vehicleNumber || '-' },
          { label: 'Source', width: 0.9, key: 'sourceType' },
          { label: 'Qty', width: 0.7, align: 'right', accessor: (r) => Number(r.totalQuantity || 0).toFixed(2) },
          { label: 'Taxable', width: 1, align: 'right', accessor: (r) => Number(r.taxableAmount || 0).toFixed(2) },
          { label: 'GST', width: 0.9, align: 'right', accessor: (r) => Number(r.gstAmount || 0).toFixed(2) },
          { label: 'Total', width: 1.1, align: 'right', accessor: (r) => Number(r.finalAmount || 0).toFixed(2) },
        ],
        rows,
        summaryCards: [
          { label: 'Challans', value: rows.length },
          { label: 'Taxable', value: fmtINR(rows.reduce((s, r) => s + (r.taxableAmount || 0), 0)) },
          { label: 'GST', value: fmtINR(rows.reduce((s, r) => s + (r.gstAmount || 0), 0)) },
          { label: 'Total Purchase', value: fmtINR(rows.reduce((s, r) => s + (r.finalAmount || 0), 0)) },
        ],
      };
    }

    case 'monthly-purchase': {
      const rows = await PurchaseChallan.aggregate([
        { $match: match },
        {
          $group: {
            _id: { year: { $year: '$date' }, month: { $month: '$date' } },
            challans: { $sum: 1 },
            qty: { $sum: '$totalQuantity' },
            taxable: { $sum: '$taxableAmount' },
            gst: { $sum: '$gstAmount' },
            total: { $sum: '$finalAmount' },
          },
        },
        { $sort: { '_id.year': -1, '_id.month': -1 } },
      ]);
      const formatted = rows.map((r) => ({ month: `${String(r._id.month).padStart(2, '0')}/${r._id.year}`, ...r }));
      return {
        title: 'MONTHLY PURCHASE REPORT',
        columns: [
          { label: 'Month', width: 1, key: 'month' },
          { label: 'Challans', width: 0.8, align: 'right', key: 'challans' },
          { label: 'Total Qty', width: 1, align: 'right', accessor: (r) => Number(r.qty || 0).toFixed(2) },
          { label: 'Taxable', width: 1.2, align: 'right', accessor: (r) => Number(r.taxable || 0).toFixed(2) },
          { label: 'GST', width: 1, align: 'right', accessor: (r) => Number(r.gst || 0).toFixed(2) },
          { label: 'Total Purchase', width: 1.2, align: 'right', accessor: (r) => Number(r.total || 0).toFixed(2) },
        ],
        rows: formatted,
        summaryCards: [
          { label: 'Months', value: formatted.length },
          { label: 'Total Purchase', value: fmtINR(formatted.reduce((s, r) => s + (r.total || 0), 0)) },
          { label: 'Total GST', value: fmtINR(formatted.reduce((s, r) => s + (r.gst || 0), 0)) },
        ],
      };
    }

    case 'company-ledger': {
      if (!query.company) throw new ApiError(400, 'Please select a company for Company Ledger report.');
      const ledger = await getCompanyLedger(query.company, { fromDate: query.fromDate, toDate: query.toDate });
      if (!ledger) throw new ApiError(404, 'Company not found.');
      return {
        title: `COMPANY LEDGER — ${ledger.company.companyName}`,
        columns: [
          { label: 'Date', width: 0.9, accessor: (r) => fmtDate(r.date) },
          { label: 'Challan', width: 1, key: 'challanNumber' },
          { label: 'Invoice/Ref', width: 1, key: 'invoiceNumber' },
          { label: 'Vehicle', width: 0.9, key: 'vehicleNumber' },
          { label: 'Material', width: 1.3, key: 'material' },
          { label: 'Qty', width: 0.6, align: 'right', accessor: (r) => (r.quantity ? Number(r.quantity).toFixed(2) : '-') },
          { label: 'Debit', width: 1, align: 'right', accessor: (r) => (r.debit ? Number(r.debit).toFixed(2) : '-') },
          { label: 'Credit', width: 1, align: 'right', accessor: (r) => (r.credit ? Number(r.credit).toFixed(2) : '-') },
          { label: 'Balance', width: 1.1, align: 'right', accessor: (r) => Number(r.runningBalance || 0).toFixed(2) },
        ],
        rows: ledger.entries,
        summaryCards: [
          { label: 'Opening', value: fmtINR(ledger.summary.openingBalance) },
          { label: 'Total Sales', value: fmtINR(ledger.summary.totalSales) },
          { label: 'Received', value: fmtINR(ledger.summary.totalReceived) },
          { label: 'Closing Bal.', value: fmtINR(ledger.summary.closingBalance) },
        ],
      };
    }

    case 'supplier-ledger': {
      if (!query.supplier) throw new ApiError(400, 'Please select a supplier for Supplier Ledger report.');
      const ledger = await getSupplierLedger(query.supplier, { fromDate: query.fromDate, toDate: query.toDate });
      if (!ledger) throw new ApiError(404, 'Supplier not found.');
      return {
        title: `SUPPLIER LEDGER — ${ledger.supplier.supplierName}`,
        columns: [
          { label: 'Date', width: 0.9, accessor: (r) => fmtDate(r.date) },
          { label: 'Purchase No', width: 1.1, key: 'challanNumber' },
          { label: 'Linked Sale', width: 1, key: 'linkedSalesChallan' },
          { label: 'Vehicle', width: 0.9, key: 'vehicleNumber' },
          { label: 'Material', width: 1.3, key: 'material' },
          { label: 'Credit (Buy)', width: 1, align: 'right', accessor: (r) => (r.credit ? Number(r.credit).toFixed(2) : '-') },
          { label: 'Debit (Paid)', width: 1, align: 'right', accessor: (r) => (r.debit ? Number(r.debit).toFixed(2) : '-') },
          { label: 'Balance', width: 1.1, align: 'right', accessor: (r) => Number(r.runningBalance || 0).toFixed(2) },
        ],
        rows: ledger.entries,
        summaryCards: [
          { label: 'Opening', value: fmtINR(ledger.summary.openingBalance) },
          { label: 'Total Purchases', value: fmtINR(ledger.summary.totalPurchases) },
          { label: 'Total Paid', value: fmtINR(ledger.summary.totalPaid) },
          { label: 'Closing Bal.', value: fmtINR(ledger.summary.closingBalance) },
        ],
      };
    }

    case 'material-wise': {
      const rows = await SalesChallanItem.aggregate([
        { $match: match },
        {
          $group: {
            _id: '$material',
            salesQty: { $sum: '$salesQuantity' },
            purchaseQty: { $sum: '$purchaseQuantity' },
            salesTaxable: { $sum: '$salesTaxableAmount' },
            purchaseTaxable: { $sum: '$purchaseTaxableAmount' },
            salesGst: { $sum: '$salesGstAmount' },
            salesTotal: { $sum: '$salesTotal' },
            margin: { $sum: '$grossMargin' },
          },
        },
        { $lookup: { from: 'materials', localField: '_id', foreignField: '_id', as: 'mat' } },
        { $unwind: { path: '$mat', preserveNullAndEmptyArrays: true } },
        { $project: { name: { $ifNull: ['$mat.materialName', 'Unknown'] }, salesQty: 1, purchaseQty: 1, salesTaxable: 1, purchaseTaxable: 1, salesGst: 1, salesTotal: 1, margin: 1 } },
        { $sort: { salesTotal: -1 } },
      ]);
      return {
        title: 'MATERIAL-WISE REPORT',
        columns: [
          { label: 'Material', width: 1.5, key: 'name' },
          { label: 'Buy Qty', width: 0.8, align: 'right', accessor: (r) => Number(r.purchaseQty || 0).toFixed(2) },
          { label: 'Sale Qty', width: 0.8, align: 'right', accessor: (r) => Number(r.salesQty || 0).toFixed(2) },
          { label: 'Buy Value', width: 1.1, align: 'right', accessor: (r) => Number(r.purchaseTaxable || 0).toFixed(2) },
          { label: 'Sale Taxable', width: 1.1, align: 'right', accessor: (r) => Number(r.salesTaxable || 0).toFixed(2) },
          { label: 'GST', width: 0.9, align: 'right', accessor: (r) => Number(r.salesGst || 0).toFixed(2) },
          { label: 'Total Sales', width: 1.1, align: 'right', accessor: (r) => Number(r.salesTotal || 0).toFixed(2) },
          { label: 'Gross Margin', width: 1.1, align: 'right', accessor: (r) => Number(r.margin || 0).toFixed(2) },
        ],
        rows,
        summaryCards: [
          { label: 'Materials', value: rows.length },
          { label: 'Total Sales', value: fmtINR(rows.reduce((s, r) => s + (r.salesTotal || 0), 0)) },
          { label: 'Total Cost', value: fmtINR(rows.reduce((s, r) => s + (r.purchaseTaxable || 0), 0)) },
          { label: 'Gross Margin', value: fmtINR(rows.reduce((s, r) => s + (r.margin || 0), 0)) },
        ],
      };
    }

    case 'project-wise': {
      const rows = await SalesChallan.aggregate([
        { $match: match },
        {
          $group: {
            _id: { $ifNull: ['$project', '$projectNameManual'] },
            challans: { $sum: 1 },
            qty: { $sum: '$totalQuantity' },
            taxable: { $sum: '$taxableAmount' },
            gst: { $sum: '$gstAmount' },
            total: { $sum: '$finalAmount' },
            cost: { $sum: '$totalPurchaseTaxable' },
            margin: { $sum: '$grossMargin' },
          },
        },
        { $lookup: { from: 'projects', localField: '_id', foreignField: '_id', as: 'proj' } },
        { $unwind: { path: '$proj', preserveNullAndEmptyArrays: true } },
        {
          $project: {
            name: {
              $cond: [
                { $ifNull: ['$proj.projectName', false] },
                '$proj.projectName',
                { $cond: [{ $eq: [{ $type: '$_id' }, 'string'] }, { $cond: [{ $ne: ['$_id', ''] }, '$_id', 'General Supply'] }, 'General Supply'] },
              ],
            },
            challans: 1, qty: 1, taxable: 1, gst: 1, total: 1, cost: 1, margin: 1,
          },
        },
        { $sort: { total: -1 } },
      ]);
      return {
        title: 'PROJECT-WISE REPORT',
        columns: [
          { label: 'Project', width: 1.8, key: 'name' },
          { label: 'Challans', width: 0.8, align: 'right', key: 'challans' },
          { label: 'Qty', width: 0.8, align: 'right', accessor: (r) => Number(r.qty || 0).toFixed(2) },
          { label: 'Cost', width: 1.1, align: 'right', accessor: (r) => Number(r.cost || 0).toFixed(2) },
          { label: 'Taxable Sale', width: 1.1, align: 'right', accessor: (r) => Number(r.taxable || 0).toFixed(2) },
          { label: 'Total Sale', width: 1.1, align: 'right', accessor: (r) => Number(r.total || 0).toFixed(2) },
          { label: 'Margin', width: 1.1, align: 'right', accessor: (r) => Number(r.margin || 0).toFixed(2) },
        ],
        rows,
        summaryCards: [
          { label: 'Projects', value: rows.length },
          { label: 'Total Sale', value: fmtINR(rows.reduce((s, r) => s + (r.total || 0), 0)) },
          { label: 'Total Margin', value: fmtINR(rows.reduce((s, r) => s + (r.margin || 0), 0)) },
        ],
      };
    }

    case 'vehicle-wise': {
      const rows = await SalesChallan.aggregate([
        { $match: match },
        {
          $group: {
            _id: '$vehicleNumber',
            trips: { $sum: 1 },
            qty: { $sum: '$totalQuantity' },
            salesTotal: { $sum: '$finalAmount' },
            freight: { $sum: '$transportCharges' },
            margin: { $sum: '$grossMargin' },
          },
        },
        { $project: { vehicleNumber: '$_id', trips: 1, qty: 1, salesTotal: 1, freight: 1, margin: 1 } },
        { $sort: { trips: -1 } },
      ]);
      return {
        title: 'VEHICLE-WISE MOVEMENT REPORT',
        columns: [
          { label: 'Vehicle No', width: 1.4, key: 'vehicleNumber' },
          { label: 'Trips', width: 0.8, align: 'right', key: 'trips' },
          { label: 'Total Qty', width: 1, align: 'right', accessor: (r) => Number(r.qty || 0).toFixed(2) },
          { label: 'Freight', width: 1.1, align: 'right', accessor: (r) => Number(r.freight || 0).toFixed(2) },
          { label: 'Sales Value', width: 1.2, align: 'right', accessor: (r) => Number(r.salesTotal || 0).toFixed(2) },
          { label: 'Margin', width: 1.1, align: 'right', accessor: (r) => Number(r.margin || 0).toFixed(2) },
        ],
        rows,
        summaryCards: [
          { label: 'Vehicles', value: rows.length },
          { label: 'Total Trips', value: rows.reduce((s, r) => s + (r.trips || 0), 0) },
          { label: 'Total Value', value: fmtINR(rows.reduce((s, r) => s + (r.salesTotal || 0), 0)) },
        ],
      };
    }

    case 'outstanding-receivables': {
      const companies = await Company.find({ isActive: true }).lean();
      const [sAgg, pAgg] = await Promise.all([
        SalesChallan.aggregate([{ $match: { status: 'active' } }, { $group: { _id: '$company', total: { $sum: '$finalAmount' } } }]),
        Payment.aggregate([{ $match: { status: 'active', direction: 'receive' } }, { $group: { _id: '$company', total: { $sum: '$amount' } } }]),
      ]);
      const sm = new Map(sAgg.map((r) => [String(r._id), r.total]));
      const pm = new Map(pAgg.map((r) => [String(r._id), r.total]));
      const rows = companies
        .map((c) => {
          const totalSales = sm.get(String(c._id)) || 0;
          const received = pm.get(String(c._id)) || 0;
          const outstanding = Number(((c.openingBalance || 0) + totalSales - received).toFixed(2));
          return { name: c.companyName, mobile: c.mobile || '-', opening: c.openingBalance || 0, totalSales, received, outstanding };
        })
        .filter((r) => r.outstanding > 0.01)
        .sort((a, b) => b.outstanding - a.outstanding);
      return {
        title: 'OUTSTANDING RECEIVABLES',
        columns: [
          { label: 'Company', width: 2, key: 'name' },
          { label: 'Mobile', width: 1.1, key: 'mobile' },
          { label: 'Opening', width: 1, align: 'right', accessor: (r) => Number(r.opening).toFixed(2) },
          { label: 'Total Sales', width: 1.1, align: 'right', accessor: (r) => Number(r.totalSales).toFixed(2) },
          { label: 'Received', width: 1.1, align: 'right', accessor: (r) => Number(r.received).toFixed(2) },
          { label: 'Outstanding', width: 1.2, align: 'right', accessor: (r) => Number(r.outstanding).toFixed(2) },
        ],
        rows,
        summaryCards: [
          { label: 'Pending Companies', value: rows.length },
          { label: 'Total Receivable', value: fmtINR(rows.reduce((s, r) => s + r.outstanding, 0)) },
        ],
      };
    }

    case 'outstanding-payables': {
      const suppliers = await Supplier.find({ isActive: true }).lean();
      const [puAgg, payAgg] = await Promise.all([
        PurchaseChallan.aggregate([{ $match: { status: 'active' } }, { $group: { _id: '$supplier', total: { $sum: '$finalAmount' } } }]),
        Payment.aggregate([{ $match: { status: 'active', direction: 'make' } }, { $group: { _id: '$supplier', total: { $sum: '$amount' } } }]),
      ]);
      const pum = new Map(puAgg.map((r) => [String(r._id), r.total]));
      const paym = new Map(payAgg.map((r) => [String(r._id), r.total]));
      const rows = suppliers
        .map((s) => {
          const totalPurchases = pum.get(String(s._id)) || 0;
          const paid = paym.get(String(s._id)) || 0;
          const outstanding = Number(((s.openingBalance || 0) + totalPurchases - paid).toFixed(2));
          return { name: s.supplierName, mobile: s.mobile || '-', opening: s.openingBalance || 0, totalPurchases, paid, outstanding };
        })
        .filter((r) => r.outstanding > 0.01)
        .sort((a, b) => b.outstanding - a.outstanding);
      return {
        title: 'OUTSTANDING PAYABLES',
        columns: [
          { label: 'Supplier', width: 2, key: 'name' },
          { label: 'Mobile', width: 1.1, key: 'mobile' },
          { label: 'Opening', width: 1, align: 'right', accessor: (r) => Number(r.opening).toFixed(2) },
          { label: 'Purchases', width: 1.1, align: 'right', accessor: (r) => Number(r.totalPurchases).toFixed(2) },
          { label: 'Paid', width: 1.1, align: 'right', accessor: (r) => Number(r.paid).toFixed(2) },
          { label: 'Payable', width: 1.2, align: 'right', accessor: (r) => Number(r.outstanding).toFixed(2) },
        ],
        rows,
        summaryCards: [
          { label: 'Pending Suppliers', value: rows.length },
          { label: 'Total Payable', value: fmtINR(rows.reduce((s, r) => s + r.outstanding, 0)) },
        ],
      };
    }

    case 'payment-collection':
    case 'payment-made': {
      const dir = type === 'payment-collection' ? 'receive' : 'make';
      const rows = await Payment.find({ status: 'active', direction: dir, ...(dateRange ? { date: dateRange } : {}) })
        .populate('company', 'companyName')
        .populate('supplier', 'supplierName')
        .sort({ date: -1 })
        .lean();
      return {
        title: dir === 'receive' ? 'PAYMENT COLLECTION REPORT' : 'PAYMENTS MADE REPORT',
        columns: [
          { label: 'Date', width: 1, accessor: (r) => fmtDate(r.date) },
          { label: 'Payment No', width: 1.2, key: 'paymentNumber' },
          { label: dir === 'receive' ? 'Company' : 'Supplier', width: 1.8, accessor: (r) => r.company?.companyName || r.supplier?.supplierName || '-' },
          { label: 'Mode', width: 1, accessor: (r) => String(r.mode || '').replace('_', ' ').toUpperCase() },
          { label: 'Reference', width: 1.2, accessor: (r) => r.referenceNumber || '-' },
          { label: 'Amount', width: 1.2, align: 'right', accessor: (r) => Number(r.amount || 0).toFixed(2) },
        ],
        rows,
        summaryCards: [
          { label: 'Transactions', value: rows.length },
          { label: dir === 'receive' ? 'Total Received' : 'Total Paid', value: fmtINR(rows.reduce((s, r) => s + (r.amount || 0), 0)) },
        ],
      };
    }

    case 'gst-summary': {
      const [salesGst, purchaseGst] = await Promise.all([
        SalesChallanItem.aggregate([
          { $match: match },
          { $group: { _id: '$salesGstRate', taxable: { $sum: '$salesTaxableAmount' }, cgst: { $sum: '$salesCgstAmount' }, sgst: { $sum: '$salesSgstAmount' }, igst: { $sum: '$salesIgstAmount' }, gst: { $sum: '$salesGstAmount' } } },
          { $sort: { _id: 1 } },
        ]),
        PurchaseChallan.aggregate([
          { $match: match },
          { $group: { _id: 'Input GST', taxable: { $sum: '$taxableAmount' }, cgst: { $sum: '$cgstAmount' }, sgst: { $sum: '$sgstAmount' }, igst: { $sum: '$igstAmount' }, gst: { $sum: '$gstAmount' } } },
        ]),
      ]);
      const rows = [
        ...salesGst.map((s) => ({ type: `Output GST (${s._id}%)`, ...s })),
        ...purchaseGst.map((p) => ({ type: 'Input GST (Total Purchases)', ...p })),
      ];
      const outGst = salesGst.reduce((s, r) => s + (r.gst || 0), 0);
      const inGst = purchaseGst.reduce((s, r) => s + (r.gst || 0), 0);
      return {
        title: 'GST SUMMARY REPORT',
        columns: [
          { label: 'Tax Bucket', width: 1.8, key: 'type' },
          { label: 'Taxable Value', width: 1.2, align: 'right', accessor: (r) => Number(r.taxable || 0).toFixed(2) },
          { label: 'CGST', width: 1, align: 'right', accessor: (r) => Number(r.cgst || 0).toFixed(2) },
          { label: 'SGST', width: 1, align: 'right', accessor: (r) => Number(r.sgst || 0).toFixed(2) },
          { label: 'IGST', width: 1, align: 'right', accessor: (r) => Number(r.igst || 0).toFixed(2) },
          { label: 'Total GST', width: 1.1, align: 'right', accessor: (r) => Number(r.gst || 0).toFixed(2) },
        ],
        rows,
        summaryCards: [
          { label: 'Output GST', value: fmtINR(outGst) },
          { label: 'Input GST', value: fmtINR(inGst) },
          { label: 'Net GST Payable', value: fmtINR(outGst - inGst) },
        ],
      };
    }

    case 'purchase-vs-sales': {
      const [sAgg, pAgg] = await Promise.all([
        SalesChallan.aggregate([
          { $match: match },
          { $group: { _id: { y: { $year: '$date' }, m: { $month: '$date' } }, sales: { $sum: '$finalAmount' }, salesTaxable: { $sum: '$taxableAmount' } } },
        ]),
        PurchaseChallan.aggregate([
          { $match: match },
          { $group: { _id: { y: { $year: '$date' }, m: { $month: '$date' } }, purchases: { $sum: '$finalAmount' }, purchaseTaxable: { $sum: '$taxableAmount' } } },
        ]),
      ]);
      const map = new Map();
      for (const s of sAgg) {
        const k = `${s._id.y}-${String(s._id.m).padStart(2, '0')}`;
        map.set(k, { period: k, salesTaxable: s.salesTaxable, sales: s.sales, purchaseTaxable: 0, purchases: 0 });
      }
      for (const p of pAgg) {
        const k = `${p._id.y}-${String(p._id.m).padStart(2, '0')}`;
        if (!map.has(k)) map.set(k, { period: k, salesTaxable: 0, sales: 0, purchaseTaxable: 0, purchases: 0 });
        Object.assign(map.get(k), { purchaseTaxable: p.purchaseTaxable, purchases: p.purchases });
      }
      const rows = Array.from(map.values())
        .map((r) => ({ ...r, difference: Number((r.sales - r.purchases).toFixed(2)) }))
        .sort((a, b) => b.period.localeCompare(a.period));
      return {
        title: 'PURCHASE VS SALES COMPARISON',
        columns: [
          { label: 'Month', width: 1, key: 'period' },
          { label: 'Sales Taxable', width: 1.2, align: 'right', accessor: (r) => Number(r.salesTaxable).toFixed(2) },
          { label: 'Sales Total', width: 1.2, align: 'right', accessor: (r) => Number(r.sales).toFixed(2) },
          { label: 'Buy Taxable', width: 1.2, align: 'right', accessor: (r) => Number(r.purchaseTaxable).toFixed(2) },
          { label: 'Buy Total', width: 1.2, align: 'right', accessor: (r) => Number(r.purchases).toFixed(2) },
          { label: 'Difference', width: 1.2, align: 'right', accessor: (r) => Number(r.difference).toFixed(2) },
        ],
        rows,
        summaryCards: [
          { label: 'Total Sales', value: fmtINR(rows.reduce((s, r) => s + r.sales, 0)) },
          { label: 'Total Purchase', value: fmtINR(rows.reduce((s, r) => s + r.purchases, 0)) },
          { label: 'Net Difference', value: fmtINR(rows.reduce((s, r) => s + r.difference, 0)) },
        ],
      };
    }

    case 'profitability': {
      const rows = await SalesChallanItem.aggregate([
        { $match: match },
        {
          $lookup: { from: 'materials', localField: 'material', foreignField: '_id', as: 'mat' },
        },
        { $unwind: { path: '$mat', preserveNullAndEmptyArrays: true } },
        {
          $project: {
            date: 1,
            vehicleNumber: 1,
            material: { $ifNull: ['$mat.materialName', '-'] },
            purchaseQty: '$purchaseQuantity',
            salesQty: '$salesQuantity',
            purchaseRate: 1,
            sellingRate: 1,
            purchaseValue: '$purchaseTaxableAmount',
            salesValue: '$salesTaxableAmount',
            grossMargin: 1,
            netContribution: 1,
            costingMethod: 1,
          },
        },
        { $sort: { date: -1 } },
      ]);
      return {
        title: 'PROFITABILITY REPORT',
        columns: [
          { label: 'Date', width: 0.9, accessor: (r) => fmtDate(r.date) },
          { label: 'Material', width: 1.3, key: 'material' },
          { label: 'Vehicle', width: 0.9, key: 'vehicleNumber' },
          { label: 'Buy Rate', width: 0.8, align: 'right', accessor: (r) => Number(r.purchaseRate || 0).toFixed(2) },
          { label: 'Sale Rate', width: 0.8, align: 'right', accessor: (r) => Number(r.sellingRate || 0).toFixed(2) },
          { label: 'Buy Val', width: 1, align: 'right', accessor: (r) => Number(r.purchaseValue || 0).toFixed(2) },
          { label: 'Sale Val', width: 1, align: 'right', accessor: (r) => Number(r.salesValue || 0).toFixed(2) },
          { label: 'Margin', width: 1, align: 'right', accessor: (r) => Number(r.grossMargin || 0).toFixed(2) },
          { label: 'Type', width: 0.9, key: 'costingMethod' },
        ],
        rows,
        summaryCards: [
          { label: 'Sales Value', value: fmtINR(rows.reduce((s, r) => s + (r.salesValue || 0), 0)) },
          { label: 'Purchase Value', value: fmtINR(rows.reduce((s, r) => s + (r.purchaseValue || 0), 0)) },
          { label: 'Gross Margin', value: fmtINR(rows.reduce((s, r) => s + (r.grossMargin || 0), 0)) },
          { label: 'Net Contrib.', value: fmtINR(rows.reduce((s, r) => s + (r.netContribution || 0), 0)) },
        ],
      };
    }

    case 'unbilled-challans': {
      const rows = await SalesChallan.find({ ...match, billingStatus: 'unbilled' })
        .populate('company', 'companyName')
        .populate('project', 'projectName')
        .sort({ date: 1 })
        .lean();
      return {
        title: 'UNBILLED CHALLANS REPORT',
        columns: [
          { label: 'Date', width: 1, accessor: (r) => fmtDate(r.date) },
          { label: 'Challan No', width: 1.2, key: 'challanNumber' },
          { label: 'Company', width: 1.8, accessor: (r) => r.company?.companyName || '-' },
          { label: 'Project', width: 1.4, accessor: (r) => r.project?.projectName || r.projectNameManual || '-' },
          { label: 'Vehicle', width: 1, key: 'vehicleNumber' },
          { label: 'Qty', width: 0.7, align: 'right', accessor: (r) => Number(r.totalQuantity || 0).toFixed(2) },
          { label: 'Amount', width: 1.2, align: 'right', accessor: (r) => Number(r.finalAmount || 0).toFixed(2) },
        ],
        rows,
        summaryCards: [
          { label: 'Unbilled Count', value: rows.length },
          { label: 'Unbilled Value', value: fmtINR(rows.reduce((s, r) => s + (r.finalAmount || 0), 0)) },
        ],
      };
    }

    default:
      throw new ApiError(400, `Unsupported report type: ${type}`);
  }
}

export const runReport = asyncHandler(async (req, res) => {
  const { type } = req.params;
  if (!REPORT_TYPES.includes(type)) throw new ApiError(400, 'Invalid report type.');
  const report = await buildReportData(type, req.query);
  // Serialize column accessor outputs for JSON response
  const formattedRows = report.rows.map((row) => {
    const out = { ...row };
    for (const col of report.columns) {
      if (col.key) continue;
      if (typeof col.accessor === 'function') {
        out[col.label] = col.accessor(row);
      }
    }
    return out;
  });
  res.json({
    success: true,
    data: {
      type,
      title: report.title,
      columns: report.columns.map((c) => ({ label: c.label, key: c.key || c.label, align: c.align || 'left' })),
      rows: formattedRows,
      summaryCards: report.summaryCards,
    },
  });
});

export const exportReport = asyncHandler(async (req, res) => {
  const { type } = req.params;
  const format = req.query.format === 'pdf' ? 'pdf' : 'csv';
  if (!REPORT_TYPES.includes(type)) throw new ApiError(400, 'Invalid report type.');

  const report = await buildReportData(type, req.query);
  await logAudit({ req, action: 'export', entityType: 'Report', entityRef: type, summary: `Exported report ${type} as ${format.toUpperCase()}` });

  if (format === 'pdf') {
    const config = await GstConfiguration.findOne({ singletonKey: 'default' }).select('+logoBinary').lean();
    return sendTablePdf(res, {
      filename: `${type}_${new Date().toISOString().slice(0, 10)}.pdf`,
      title: report.title,
      subtitle: `${req.query.fromDate || 'All'} to ${req.query.toDate || 'Present'}`,
      companyProfile: config,
      columns: report.columns,
      rows: report.rows,
      summaryCards: report.summaryCards,
    });
  }

  return sendCsvResponse(res, `${type}_${new Date().toISOString().slice(0, 10)}.csv`, report.columns, report.rows);
});
