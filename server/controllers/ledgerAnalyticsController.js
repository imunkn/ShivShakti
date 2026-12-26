import { SalesChallan, SalesChallanItem, PurchaseChallan, PurchaseChallanItem } from '../models/index.js';
import { getCompanyLedger, getSupplierLedger } from '../services/ledgerService.js';
import { ApiError, asyncHandler } from '../utils/apiError.js';
import { parseDateRange } from '../utils/sanitize.js';

export const companyLedgerHandler = asyncHandler(async (req, res) => {
  const result = await getCompanyLedger(req.params.companyId, {
    fromDate: req.query.fromDate,
    toDate: req.query.toDate,
  });
  if (!result) throw new ApiError(404, 'Company not found.');
  res.json({ success: true, data: result });
});

export const supplierLedgerHandler = asyncHandler(async (req, res) => {
  const result = await getSupplierLedger(req.params.supplierId, {
    fromDate: req.query.fromDate,
    toDate: req.query.toDate,
  });
  if (!result) throw new ApiError(404, 'Supplier not found.');
  res.json({ success: true, data: result });
});

export const getAnalytics = asyncHandler(async (req, res) => {
  const { dimension = 'material', fromDate, toDate } = req.query;
  const dateRange = parseDateRange(fromDate, toDate);
  const match = { status: 'active', ...(dateRange ? { date: dateRange } : {}) };

  if (dimension === 'material') {
    const [salesByMat, purchByMat] = await Promise.all([
      SalesChallanItem.aggregate([
        { $match: match },
        {
          $group: {
            _id: '$material',
            salesQty: { $sum: '$salesQuantity' },
            salesTaxable: { $sum: '$salesTaxableAmount' },
            salesGst: { $sum: '$salesGstAmount' },
            salesTotal: { $sum: '$salesTotal' },
            avgSellingRate: { $avg: '$sellingRate' },
            grossMargin: { $sum: '$grossMargin' },
            netContribution: { $sum: '$netContribution' },
            freight: { $sum: '$transportCharges' },
            otherCharges: { $sum: '$otherCharges' },
            linkedCost: { $sum: { $cond: [{ $ne: ['$purchaseLinkMode', 'none'] }, '$purchaseTaxableAmount', 0] } },
            estimatedCost: { $sum: { $cond: [{ $eq: ['$purchaseLinkMode', 'none'] }, '$purchaseTaxableAmount', 0] } },
            count: { $sum: 1 },
          },
        },
        { $lookup: { from: 'materials', localField: '_id', foreignField: '_id', as: 'mat' } },
        { $unwind: { path: '$mat', preserveNullAndEmptyArrays: true } },
        {
          $project: {
            name: { $ifNull: ['$mat.materialName', 'Unknown'] },
            unit: { $ifNull: ['$mat.unit', '-'] },
            salesQty: 1,
            salesTaxable: 1,
            salesGst: 1,
            salesTotal: 1,
            avgSellingRate: 1,
            grossMargin: 1,
            netContribution: 1,
            freight: 1,
            otherCharges: 1,
            linkedCost: 1,
            estimatedCost: 1,
            count: 1,
          },
        },
        { $sort: { salesTotal: -1 } },
      ]),
      PurchaseChallanItem.aggregate([
        { $match: match },
        {
          $group: {
            _id: '$material',
            purchaseQty: { $sum: '$quantity' },
            purchaseTaxable: { $sum: '$taxableAmount' },
            purchaseGst: { $sum: '$gstAmount' },
            purchaseTotal: { $sum: '$finalAmount' },
            avgPurchaseRate: { $avg: '$purchaseRate' },
          },
        },
      ]),
    ]);

    const pMap = new Map(purchByMat.map((p) => [String(p._id), p]));
    const rows = salesByMat.map((s) => {
      const p = pMap.get(String(s._id)) || {};
      const avgP = p.purchaseQty > 0 ? p.purchaseTaxable / p.purchaseQty : (p.avgPurchaseRate || 0);
      const avgS = s.salesQty > 0 ? s.salesTaxable / s.salesQty : (s.avgSellingRate || 0);
      return {
        ...s,
        purchaseQty: Number((p.purchaseQty || 0).toFixed(2)),
        purchaseTaxable: Number((p.purchaseTaxable || 0).toFixed(2)),
        purchaseTotal: Number((p.purchaseTotal || 0).toFixed(2)),
        avgPurchaseRate: Number(avgP.toFixed(2)),
        avgSellingRate: Number(avgS.toFixed(2)),
        rateSpread: Number((avgS - avgP).toFixed(2)),
        grossMargin: Number((s.grossMargin || 0).toFixed(2)),
        netContribution: Number((s.netContribution || 0).toFixed(2)),
      };
    });
    return res.json({ success: true, data: { dimension, rows } });
  }

  if (dimension === 'supplier') {
    const [purch, salesLinked] = await Promise.all([
      PurchaseChallanItem.aggregate([
        { $match: match },
        {
          $group: {
            _id: '$supplier',
            qty: { $sum: '$quantity' },
            taxable: { $sum: '$taxableAmount' },
            gst: { $sum: '$gstAmount' },
            total: { $sum: '$finalAmount' },
            avgRate: { $avg: '$purchaseRate' },
            count: { $sum: 1 },
          },
        },
        { $lookup: { from: 'suppliers', localField: '_id', foreignField: '_id', as: 'sup' } },
        { $unwind: { path: '$sup', preserveNullAndEmptyArrays: true } },
        { $project: { name: { $ifNull: ['$sup.supplierName', 'Unknown'] }, qty: 1, taxable: 1, gst: 1, total: 1, avgRate: 1, count: 1 } },
        { $sort: { total: -1 } },
      ]),
      SalesChallanItem.aggregate([
        { $match: { ...match, supplier: { $ne: null } } },
        { $group: { _id: '$supplier', salesValue: { $sum: '$salesTotal' }, margin: { $sum: '$grossMargin' } } },
      ]),
    ]);
    const slMap = new Map(salesLinked.map((r) => [String(r._id), r]));
    const rows = purch.map((r) => ({
      ...r,
      avgRate: Number((r.avgRate || 0).toFixed(2)),
      salesValue: Number((slMap.get(String(r._id))?.salesValue || 0).toFixed(2)),
      margin: Number((slMap.get(String(r._id))?.margin || 0).toFixed(2)),
    }));
    return res.json({ success: true, data: { dimension, rows } });
  }

  if (dimension === 'company') {
    const rows = await SalesChallan.aggregate([
      { $match: match },
      {
        $group: {
          _id: '$company',
          challans: { $sum: 1 },
          qty: { $sum: '$totalQuantity' },
          taxable: { $sum: '$taxableAmount' },
          gst: { $sum: '$gstAmount' },
          discount: { $sum: '$discountAmount' },
          total: { $sum: '$finalAmount' },
          paid: { $sum: '$paidAmount' },
          outstanding: { $sum: '$outstandingAmount' },
          grossMargin: { $sum: '$grossMargin' },
          netContribution: { $sum: '$netContribution' },
        },
      },
      { $lookup: { from: 'companies', localField: '_id', foreignField: '_id', as: 'comp' } },
      { $unwind: { path: '$comp', preserveNullAndEmptyArrays: true } },
      { $project: { name: { $ifNull: ['$comp.companyName', 'Unknown'] }, challans: 1, qty: 1, taxable: 1, gst: 1, discount: 1, total: 1, paid: 1, outstanding: 1, grossMargin: 1, netContribution: 1 } },
      { $sort: { total: -1 } },
    ]);
    return res.json({ success: true, data: { dimension, rows } });
  }

  if (dimension === 'project') {
    const rows = await SalesChallan.aggregate([
      { $match: match },
      {
        $group: {
          _id: { $ifNull: ['$project', '$projectNameManual'] },
          challans: { $sum: 1 },
          qty: { $sum: '$totalQuantity' },
          salesTaxable: { $sum: '$taxableAmount' },
          purchaseTaxable: { $sum: '$totalPurchaseTaxable' },
          salesTotal: { $sum: '$finalAmount' },
          freight: { $sum: '$transportCharges' },
          otherCharges: { $sum: '$otherCharges' },
          grossMargin: { $sum: '$grossMargin' },
          netContribution: { $sum: '$netContribution' },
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
          challans: 1,
          qty: 1,
          salesTaxable: 1,
          purchaseTaxable: 1,
          salesTotal: 1,
          freight: 1,
          otherCharges: 1,
          grossMargin: 1,
          netContribution: 1,
        },
      },
      { $sort: { salesTotal: -1 } },
    ]);
    return res.json({ success: true, data: { dimension, rows } });
  }

  if (dimension === 'vehicle') {
    const rows = await SalesChallan.aggregate([
      { $match: match },
      {
        $group: {
          _id: '$vehicleNumber',
          trips: { $sum: 1 },
          qty: { $sum: '$totalQuantity' },
          salesTotal: { $sum: '$finalAmount' },
          purchaseTotal: { $sum: '$totalPurchaseAmount' },
          freight: { $sum: '$transportCharges' },
          grossMargin: { $sum: '$grossMargin' },
        },
      },
      { $project: { name: '$_id', trips: 1, qty: 1, salesTotal: 1, purchaseTotal: 1, freight: 1, grossMargin: 1 } },
      { $sort: { trips: -1 } },
    ]);
    return res.json({ success: true, data: { dimension, rows } });
  }

  // Profitability breakdown distinguishing realized (actual_linked) vs estimated
  const [byCosting, totalsAgg] = await Promise.all([
    SalesChallanItem.aggregate([
      { $match: match },
      {
        $group: {
          _id: '$costingMethod',
          items: { $sum: 1 },
          salesQty: { $sum: '$salesQuantity' },
          purchaseQty: { $sum: '$purchaseQuantity' },
          salesTaxable: { $sum: '$salesTaxableAmount' },
          purchaseTaxable: { $sum: '$purchaseTaxableAmount' },
          freight: { $sum: '$transportCharges' },
          otherCharges: { $sum: '$otherCharges' },
          grossMargin: { $sum: '$grossMargin' },
          netContribution: { $sum: '$netContribution' },
        },
      },
    ]),
    SalesChallanItem.aggregate([
      { $match: match },
      {
        $group: {
          _id: '$material',
          salesQty: { $sum: '$salesQuantity' },
          purchaseQty: { $sum: '$purchaseQuantity' },
          salesValue: { $sum: '$salesTaxableAmount' },
          purchaseValue: { $sum: '$purchaseTaxableAmount' },
          freight: { $sum: '$transportCharges' },
          otherCosts: { $sum: '$otherCharges' },
          grossMargin: { $sum: '$grossMargin' },
          netContribution: { $sum: '$netContribution' },
        },
      },
      { $lookup: { from: 'materials', localField: '_id', foreignField: '_id', as: 'mat' } },
      { $unwind: { path: '$mat', preserveNullAndEmptyArrays: true } },
      { $project: { name: { $ifNull: ['$mat.materialName', 'Unknown'] }, salesQty: 1, purchaseQty: 1, salesValue: 1, purchaseValue: 1, freight: 1, otherCosts: 1, grossMargin: 1, netContribution: 1 } },
      { $sort: { netContribution: -1 } },
    ]),
  ]);

  res.json({ success: true, data: { dimension: 'profitability', byCosting, rows: totalsAgg } });
});
