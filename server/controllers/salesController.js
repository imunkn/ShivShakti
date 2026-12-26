import Decimal from 'decimal.js';
import { z } from 'zod';
import {
  SalesChallan,
  SalesChallanItem,
  PurchaseChallan,
  PurchaseChallanItem,
  Company,
  Supplier,
  Material,
  GstConfiguration,
} from '../models/index.js';
import { withOptionalTransaction } from '../config/db.js';
import { ApiError, asyncHandler } from '../utils/apiError.js';
import {
  calculateSalesChallanItem,
  aggregateTotals,
  determineTaxType,
  computeDueDate,
  computeOutstandingAndStatus,
  roundQty,
} from '../services/calculationEngine.js';
import { getNextSequenceNumber } from '../services/counterService.js';
import { parseDateRange, parsePagination, escapeRegex } from '../utils/sanitize.js';
import { sendCsvResponse } from '../utils/csvExport.js';
import { sendTablePdf, fmtDate, fmtINR } from '../utils/pdfExport.js';
import { logAudit } from '../utils/audit.js';

const salesItemSchema = z.object({
  supplier: z.string().optional().nullable().default(null),
  material: z.string().min(1, 'Material is required for every item.'),
  purchaseQuantity: z.coerce.number().min(0).optional(),
  purchaseUnit: z.string().max(40).optional(),
  purchaseRate: z.coerce.number().min(0).optional().default(0),
  purchaseGstRate: z.coerce.number().min(0).max(100).optional().default(0),
  purchaseGstMode: z.enum(['exclusive', 'inclusive']).optional().default('exclusive'),
  purchaseDiscountType: z.enum(['none', 'fixed', 'percentage']).optional().default('none'),
  purchaseDiscountValue: z.coerce.number().min(0).optional().default(0),

  salesQuantity: z.coerce.number().positive('Sales quantity must be greater than 0.'),
  salesUnit: z.string().max(40).optional().default('Ton'),
  sellingRate: z.coerce.number().min(0, 'Selling rate cannot be negative.'),
  salesGstRate: z.coerce.number().min(0).max(100).optional().default(0),
  salesGstMode: z.enum(['exclusive', 'inclusive']).optional().default('exclusive'),
  salesDiscountType: z.enum(['none', 'fixed', 'percentage']).optional().default('none'),
  salesDiscountValue: z.coerce.number().min(0).optional().default(0),
  transportCharges: z.coerce.number().min(0).optional().default(0),
  otherCharges: z.coerce.number().min(0).optional().default(0),

  purchaseLinkMode: z.enum(['new', 'existing', 'none']).optional().default('new'),
  linkedPurchaseItem: z.string().optional().nullable().default(null),
});

export const createSalesChallanSchema = z.object({
  date: z.string().min(1, 'Date is required.'),
  company: z.string().min(1, 'Company is required.'),
  project: z.string().optional().nullable().default(null),
  projectNameManual: z.string().max(160).optional().default(''),
  vehicleNumber: z.string().min(2, 'Vehicle number is required.').max(40).trim(),
  remarks: z.string().max(1000).optional().default(''),
  items: z.array(salesItemSchema).min(1, 'At least one material item is required.'),
});

export const updateSalesMetaSchema = z.object({
  date: z.string().min(1).optional(),
  vehicleNumber: z.string().min(2).max(40).trim().optional(),
  projectNameManual: z.string().max(160).optional(),
  remarks: z.string().max(1000).optional(),
});

export const cancelReasonSchema = z.object({
  reason: z.string().max(300).optional().default('Cancelled by user'),
});

/**
 * Helper to fetch latest historical purchase rate for a supplier + material combination.
 */
export const getLatestPurchaseRate = asyncHandler(async (req, res) => {
  const { supplierId, materialId } = req.query;
  if (!materialId) {
    throw new ApiError(400, 'materialId is required.');
  }

  let latestItem = null;
  if (supplierId) {
    latestItem = await PurchaseChallanItem.findOne({
      supplier: supplierId,
      material: materialId,
      status: 'active',
    })
      .sort({ date: -1, createdAt: -1 })
      .lean();
  }

  // Fallback to material default rate
  const material = await Material.findById(materialId).lean();

  // Compute weighted average rate for unlinked stock reference
  const agg = await PurchaseChallanItem.aggregate([
    { $match: { material: material?._id, status: 'active' } },
    {
      $group: {
        _id: null,
        totalQty: { $sum: '$quantity' },
        totalTaxable: { $sum: '$taxableAmount' },
      },
    },
  ]);

  const weightedAvgRate =
    agg[0]?.totalQty > 0
      ? Number((agg[0].totalTaxable / agg[0].totalQty).toFixed(2))
      : material?.defaultPurchaseRate || 0;

  res.json({
    success: true,
    data: {
      suggestedPurchaseRate: latestItem ? latestItem.purchaseRate : material?.defaultPurchaseRate || 0,
      suggestedGstRate: latestItem ? latestItem.gstRate : material?.defaultGstRate ?? 5,
      suggestedGstMode: latestItem ? latestItem.gstMode : 'exclusive',
      suggestedUnit: latestItem ? latestItem.unit : material?.unit === 'Custom' ? material?.customUnit || 'Unit' : material?.unit || 'Ton',
      defaultSellingRate: material?.defaultSellingRate || 0,
      weightedAvgRate,
      lastPurchaseDate: latestItem?.date || null,
      source: latestItem ? 'historical_supplier_rate' : 'material_default_rate',
    },
  });
});

/**
 * Helper: Release previously linked purchase allocations for a sales challan before edit or cancel.
 */
async function releaseLinkedPurchaseAllocations(salesChallanId, session = null) {
  const existingItems = await SalesChallanItem.find({ salesChallan: salesChallanId, status: 'active' }).session(session || null);

  for (const sItem of existingItems) {
    if (sItem.purchaseLinkMode === 'existing' && sItem.linkedPurchaseItem) {
      const pItem = await PurchaseChallanItem.findById(sItem.linkedPurchaseItem).session(session || null);
      if (pItem) {
        pItem.linkedSalesAllocations = (pItem.linkedSalesAllocations || []).filter(
          (a) => String(a.salesItem) !== String(sItem._id)
        );
        const newAllocated = pItem.linkedSalesAllocations.reduce((sum, a) => sum + (a.allocatedQty || 0), 0);
        pItem.allocatedQuantity = roundQty(newAllocated);
        await pItem.save({ session: session || undefined });

        const pChallan = await PurchaseChallan.findById(pItem.purchaseChallan).session(session || null);
        if (pChallan) {
          pChallan.linkedSalesChallans = (pChallan.linkedSalesChallans || []).filter(
            (id) => String(id) !== String(salesChallanId)
          );
          await pChallan.save({ session: session || undefined });
        }
      }
    } else if (sItem.purchaseLinkMode === 'new' && sItem.linkedPurchaseChallan) {
      const pChallan = await PurchaseChallan.findById(sItem.linkedPurchaseChallan).session(session || null);
      if (pChallan && pChallan.sourceType === 'linked_sales' && pChallan.status === 'active') {
        pChallan.status = 'cancelled';
        pChallan.cancellationReason = `Auto-cancelled because linked sales challan was modified/cancelled.`;
        pChallan.cancelledAt = new Date();
        await pChallan.save({ session: session || undefined });
        await PurchaseChallanItem.updateMany(
          { purchaseChallan: pChallan._id },
          { $set: { status: 'cancelled' } },
          { session: session || undefined }
        );
      }
    }
  }
}

export const createSalesChallan = asyncHandler(async (req, res) => {
  const payload = req.body;

  const result = await withOptionalTransaction(async (session) => {
    const [config, company] = await Promise.all([
      GstConfiguration.findOne({ singletonKey: 'default' }).session(session || null).lean(),
      Company.findById(payload.company).session(session || null).lean(),
    ]);
    if (!company) throw new ApiError(404, 'Selected company not found.');

    const businessState = config?.state || 'Gujarat';
    const salesTaxType = determineTaxType(businessState, company.state);
    const challanDate = new Date(payload.date);
    if (Number.isNaN(challanDate.getTime())) throw new ApiError(400, 'Invalid challan date.');

    const challanNumber = await getNextSequenceNumber('sales_challan', challanDate, session);

    const salesLineResults = [];
    const preparedItems = [];
    const supplierIdSet = new Set();
    const materialIdSet = new Set();
    const linkedPurchaseChallanIds = new Set();

    // Group items requiring 'new' linked purchase by supplier
    const newPurchaseGroups = new Map();

    // Load suppliers & materials in bulk
    const supplierIds = [...new Set(payload.items.map((i) => i.supplier).filter(Boolean))];
    const materialIds = [...new Set(payload.items.map((i) => i.material).filter(Boolean))];
    const [supplierDocs, materialDocs] = await Promise.all([
      supplierIds.length ? Supplier.find({ _id: { $in: supplierIds } }).session(session || null).lean() : [],
      Material.find({ _id: { $in: materialIds } }).session(session || null).lean(),
    ]);

    const supplierMap = new Map(supplierDocs.map((s) => [String(s._id), s]));
    const materialMap = new Map(materialDocs.map((m) => [String(m._id), m]));

    for (let idx = 0; idx < payload.items.length; idx++) {
      const raw = payload.items[idx];
      const mat = materialMap.get(String(raw.material));
      if (!mat) throw new ApiError(400, `Item #${idx + 1}: Material not found.`);

      const linkMode = raw.purchaseLinkMode || (raw.supplier ? 'new' : 'none');
      let supplierDoc = raw.supplier ? supplierMap.get(String(raw.supplier)) : null;

      if (linkMode !== 'none' && !supplierDoc && linkMode === 'new') {
        throw new ApiError(400, `Item #${idx + 1}: Supplier is required to create a linked purchase entry.`);
      }

      let existingPurchaseItem = null;
      if (linkMode === 'existing') {
        if (!raw.linkedPurchaseItem) {
          throw new ApiError(400, `Item #${idx + 1}: Please select an existing purchase entry to link.`);
        }
        existingPurchaseItem = await PurchaseChallanItem.findOne({
          _id: raw.linkedPurchaseItem,
          status: 'active',
        }).session(session || null);
        if (!existingPurchaseItem) {
          throw new ApiError(404, `Item #${idx + 1}: Selected existing purchase item not found or cancelled.`);
        }
        const neededQty = roundQty(raw.purchaseQuantity ?? raw.salesQuantity);
        const remainingQty = new Decimal(existingPurchaseItem.quantity).minus(existingPurchaseItem.allocatedQuantity || 0);
        if (new Decimal(neededQty).gt(remainingQty)) {
          throw new ApiError(
            409,
            `Item #${idx + 1}: Duplicate/over-allocation prevented. Remaining unallocated qty is ${remainingQty.toFixed(2)}, requested ${neededQty}.`
          );
        }
        if (!supplierDoc) {
          supplierDoc = await Supplier.findById(existingPurchaseItem.supplier).session(session || null).lean();
        }
      }

      const purchaseTaxType = determineTaxType(businessState, supplierDoc?.state || businessState);

      // Compute weighted average rate if linkMode === 'none' and purchaseRate not provided
      let effectivePurchaseRate = raw.purchaseRate ?? 0;
      let costingMethod = 'actual_linked';
      if (linkMode === 'existing' && existingPurchaseItem) {
        effectivePurchaseRate = existingPurchaseItem.purchaseRate;
        costingMethod = 'actual_linked';
      } else if (linkMode === 'none') {
        costingMethod = effectivePurchaseRate > 0 ? 'estimated' : 'weighted_average';
        if (effectivePurchaseRate === 0) {
          const avgAgg = await PurchaseChallanItem.aggregate([
            { $match: { material: mat._id, status: 'active' } },
            { $group: { _id: null, qty: { $sum: '$quantity' }, taxable: { $sum: '$taxableAmount' } } },
          ]);
          effectivePurchaseRate =
            avgAgg[0]?.qty > 0
              ? Number((avgAgg[0].taxable / avgAgg[0].qty).toFixed(2))
              : mat.defaultPurchaseRate || 0;
        }
      }

      const calc = calculateSalesChallanItem(
        {
          ...raw,
          purchaseRate: effectivePurchaseRate,
          purchaseQuantity: linkMode === 'none' ? raw.salesQuantity : (raw.purchaseQuantity ?? raw.salesQuantity),
        },
        { salesTaxType, purchaseTaxType }
      );

      salesLineResults.push(calc.sales);
      materialIdSet.add(String(mat._id));
      if (supplierDoc) supplierIdSet.add(String(supplierDoc._id));

      const itemPayload = {
        date: challanDate,
        company: company._id,
        project: payload.project || null,
        projectNameManual: payload.projectNameManual || '',
        vehicleNumber: payload.vehicleNumber.toUpperCase(),
        supplier: supplierDoc?._id || null,
        material: mat._id,

        purchaseQuantity: calc.purchaseQuantity,
        purchaseUnit: raw.purchaseUnit || raw.salesUnit || mat.unit,
        purchaseRate: effectivePurchaseRate,
        purchaseGstRate: linkMode === 'existing' && existingPurchaseItem ? existingPurchaseItem.gstRate : (raw.purchaseGstRate ?? 0),
        purchaseGstMode: linkMode === 'existing' && existingPurchaseItem ? existingPurchaseItem.gstMode : (raw.purchaseGstMode || 'exclusive'),
        purchaseDiscountType: raw.purchaseDiscountType || 'none',
        purchaseDiscountValue: raw.purchaseDiscountValue ?? 0,
        purchaseTaxType,
        purchaseGrossAmount: calc.purchase.grossAmount,
        purchaseDiscountAmount: calc.purchase.discountAmount,
        purchaseTaxableAmount: calc.purchase.taxableAmount,
        purchaseGstAmount: calc.purchase.gstAmount,
        purchaseCgstAmount: calc.purchase.cgstAmount,
        purchaseSgstAmount: calc.purchase.sgstAmount,
        purchaseIgstAmount: calc.purchase.igstAmount,
        purchaseTotal: calc.purchase.finalAmount,

        salesQuantity: calc.salesQuantity,
        salesUnit: raw.salesUnit || mat.unit,
        sellingRate: raw.sellingRate,
        salesGstRate: raw.salesGstRate ?? 0,
        salesGstMode: raw.salesGstMode || 'exclusive',
        salesDiscountType: raw.salesDiscountType || 'none',
        salesDiscountValue: raw.salesDiscountValue ?? 0,
        salesTaxType,
        transportCharges: calc.sales.transportCharges,
        otherCharges: calc.sales.otherCharges,
        salesGrossAmount: calc.sales.grossAmount,
        salesDiscountAmount: calc.sales.discountAmount,
        salesTaxableAmount: calc.sales.taxableAmount,
        salesGstAmount: calc.sales.gstAmount,
        salesCgstAmount: calc.sales.cgstAmount,
        salesSgstAmount: calc.sales.sgstAmount,
        salesIgstAmount: calc.sales.igstAmount,
        salesTotal: calc.sales.finalAmount,

        grossMargin: calc.grossMargin,
        netContribution: calc.netContribution,
        marginPercent: calc.marginPercent,
        costingMethod,
        purchaseLinkMode: linkMode,
        linkedPurchaseItem: existingPurchaseItem?._id || null,
        linkedPurchaseChallan: existingPurchaseItem?.purchaseChallan || null,
        _existingPurchaseItemDoc: existingPurchaseItem,
        _purchaseCalc: calc.purchase,
        _supplierDoc: supplierDoc,
      };

      preparedItems.push(itemPayload);

      if (linkMode === 'new' && supplierDoc) {
        const key = String(supplierDoc._id);
        if (!newPurchaseGroups.has(key)) {
          newPurchaseGroups.set(key, { supplier: supplierDoc, purchaseTaxType, entries: [] });
        }
        newPurchaseGroups.get(key).entries.push(itemPayload);
      }
    }

    const salesTotals = aggregateTotals(salesLineResults);
    const totalQty = preparedItems.reduce((s, i) => s.plus(i.salesQuantity), new Decimal(0)).toNumber();
    const totalPurchaseTaxable = preparedItems.reduce((s, i) => s.plus(i.purchaseTaxableAmount), new Decimal(0)).toDecimalPlaces(2).toNumber();
    const totalPurchaseAmount = preparedItems.reduce((s, i) => s.plus(i.purchaseTotal), new Decimal(0)).toDecimalPlaces(2).toNumber();
    const grossMargin = preparedItems.reduce((s, i) => s.plus(i.grossMargin), new Decimal(0)).toDecimalPlaces(2).toNumber();
    const netContribution = preparedItems.reduce((s, i) => s.plus(i.netContribution), new Decimal(0)).toDecimalPlaces(2).toNumber();

    const [salesChallan] = await SalesChallan.create(
      [
        {
          challanNumber,
          date: challanDate,
          company: company._id,
          project: payload.project || null,
          projectNameManual: payload.projectNameManual || '',
          vehicleNumber: payload.vehicleNumber.toUpperCase(),
          taxType: salesTaxType,
          ...salesTotals,
          totalPurchaseTaxable,
          totalPurchaseAmount,
          grossMargin,
          netContribution,
          itemCount: preparedItems.length,
          totalQuantity: roundQty(totalQty),
          suppliers: Array.from(supplierIdSet),
          materials: Array.from(materialIdSet),
          paidAmount: 0,
          outstandingAmount: salesTotals.finalAmount,
          paymentStatus: salesTotals.finalAmount === 0 ? 'paid' : 'unpaid',
          billingStatus: 'unbilled',
          remarks: payload.remarks || '',
          createdBy: req.user?._id || null,
        },
      ],
      { session: session || undefined }
    );

    // Create SalesChallanItems & link to new/existing purchases
    const createdSalesItems = [];
    for (const p of preparedItems) {
      const { _existingPurchaseItemDoc, _purchaseCalc, _supplierDoc, ...docFields } = p;
      const [sItem] = await SalesChallanItem.create(
        [{ ...docFields, salesChallan: salesChallan._id }],
        { session: session || undefined }
      );
      p._savedSalesItem = sItem;
      createdSalesItems.push(sItem);

      if (p.purchaseLinkMode === 'existing' && _existingPurchaseItemDoc) {
        _existingPurchaseItemDoc.allocatedQuantity = roundQty(
          new Decimal(_existingPurchaseItemDoc.allocatedQuantity || 0).plus(p.purchaseQuantity).toNumber()
        );
        _existingPurchaseItemDoc.linkedSalesAllocations.push({
          salesChallan: salesChallan._id,
          salesItem: sItem._id,
          company: company._id,
          allocatedQty: p.purchaseQuantity,
          allocatedAt: new Date(),
        });
        await _existingPurchaseItemDoc.save({ session: session || undefined });

        const pChallan = await PurchaseChallan.findById(_existingPurchaseItemDoc.purchaseChallan).session(session || null);
        if (pChallan) {
          if (!pChallan.linkedSalesChallans.some((id) => String(id) === String(salesChallan._id))) {
            pChallan.linkedSalesChallans.push(salesChallan._id);
          }
          if (!pChallan.linkedCompanies.some((id) => String(id) === String(company._id))) {
            pChallan.linkedCompanies.push(company._id);
          }
          await pChallan.save({ session: session || undefined });
          linkedPurchaseChallanIds.add(String(pChallan._id));
        }
      }
    }

    // Create auto-linked PurchaseChallan per supplier group
    for (const group of newPurchaseGroups.values()) {
      const pTotals = aggregateTotals(group.entries.map((e) => e._purchaseCalc));
      const pQty = group.entries.reduce((s, e) => s.plus(e.purchaseQuantity), new Decimal(0)).toNumber();
      const pNumber = await getNextSequenceNumber('purchase_challan', challanDate, session);
      const dueDate = computeDueDate(challanDate, group.supplier.creditPeriod ?? 30);

      const [pChallan] = await PurchaseChallan.create(
        [
          {
            challanNumber: pNumber,
            date: challanDate,
            supplier: group.supplier._id,
            project: payload.project || null,
            projectNameManual: payload.projectNameManual || '',
            vehicleNumber: payload.vehicleNumber.toUpperCase(),
            taxType: group.purchaseTaxType,
            sourceType: 'linked_sales',
            linkedSalesChallans: [salesChallan._id],
            linkedCompanies: [company._id],
            grossAmount: pTotals.grossAmount,
            discountAmount: pTotals.discountAmount,
            taxableAmount: pTotals.taxableAmount,
            gstAmount: pTotals.gstAmount,
            cgstAmount: pTotals.cgstAmount,
            sgstAmount: pTotals.sgstAmount,
            igstAmount: pTotals.igstAmount,
            freightCharges: pTotals.transportCharges,
            otherCharges: pTotals.otherCharges,
            finalAmount: pTotals.finalAmount,
            itemCount: group.entries.length,
            totalQuantity: roundQty(pQty),
            materials: group.entries.map((e) => e.material),
            paidAmount: 0,
            outstandingAmount: pTotals.finalAmount,
            dueDate,
            paymentStatus: pTotals.finalAmount === 0 ? 'paid' : 'unpaid',
            remarks: `Auto-linked from Sales Challan ${challanNumber}`,
            createdBy: req.user?._id || null,
          },
        ],
        { session: session || undefined }
      );

      linkedPurchaseChallanIds.add(String(pChallan._id));

      for (const entry of group.entries) {
        const [pItem] = await PurchaseChallanItem.create(
          [
            {
              purchaseChallan: pChallan._id,
              date: challanDate,
              supplier: group.supplier._id,
              material: entry.material,
              project: payload.project || null,
              projectNameManual: payload.projectNameManual || '',
              vehicleNumber: payload.vehicleNumber.toUpperCase(),
              quantity: entry.purchaseQuantity,
              allocatedQuantity: entry.purchaseQuantity,
              unit: entry.purchaseUnit,
              purchaseRate: entry.purchaseRate,
              gstRate: entry.purchaseGstRate,
              gstMode: entry.purchaseGstMode,
              discountType: entry.purchaseDiscountType,
              discountValue: entry.purchaseDiscountValue,
              taxType: group.purchaseTaxType,
              grossAmount: entry._purchaseCalc.grossAmount,
              discountAmount: entry._purchaseCalc.discountAmount,
              taxableAmount: entry._purchaseCalc.taxableAmount,
              gstAmount: entry._purchaseCalc.gstAmount,
              cgstAmount: entry._purchaseCalc.cgstAmount,
              sgstAmount: entry._purchaseCalc.sgstAmount,
              igstAmount: entry._purchaseCalc.igstAmount,
              finalAmount: entry._purchaseCalc.finalAmount,
              sourceType: 'linked_sales',
              linkedSalesAllocations: [
                {
                  salesChallan: salesChallan._id,
                  salesItem: entry._savedSalesItem._id,
                  company: company._id,
                  allocatedQty: entry.purchaseQuantity,
                  allocatedAt: new Date(),
                },
              ],
            },
          ],
          { session: session || undefined }
        );

        await SalesChallanItem.updateOne(
          { _id: entry._savedSalesItem._id },
          { $set: { linkedPurchaseChallan: pChallan._id, linkedPurchaseItem: pItem._id } },
          { session: session || undefined }
        );
      }
    }

    salesChallan.linkedPurchaseChallans = Array.from(linkedPurchaseChallanIds);
    await salesChallan.save({ session: session || undefined });

    return {
      salesChallan,
      linkedPurchaseCount: linkedPurchaseChallanIds.size,
    };
  });

  await logAudit({
    req,
    action: 'create',
    entityType: 'SalesChallan',
    entityId: result.salesChallan._id,
    entityRef: result.salesChallan.challanNumber,
    summary: `Created Sales Challan ${result.salesChallan.challanNumber} (Vehicle: ${result.salesChallan.vehicleNumber}, Total: Rs.${result.salesChallan.finalAmount}) with ${result.linkedPurchaseCount} linked purchase(s)`,
  });

  const populated = await SalesChallan.findById(result.salesChallan._id)
    .populate('company', 'companyName state gstin')
    .populate('project', 'projectName')
    .populate('linkedPurchaseChallans', 'challanNumber finalAmount supplier')
    .lean();

  res.status(201).json({
    success: true,
    message: `Sales Challan ${result.salesChallan.challanNumber} created successfully.`,
    data: populated,
  });
});

function buildSalesFilter(query = {}) {
  const filter = {};
  if (query.status === 'all') {
    // show all
  } else if (query.status === 'cancelled') {
    filter.status = 'cancelled';
  } else {
    filter.status = 'active';
  }

  const dateRange = parseDateRange(query.fromDate, query.toDate);
  if (dateRange) filter.date = dateRange;

  if (query.company) filter.company = query.company;
  if (query.project) filter.project = query.project;
  if (query.supplier) filter.suppliers = query.supplier;
  if (query.material) filter.materials = query.material;
  if (query.billingStatus) filter.billingStatus = query.billingStatus;
  if (query.paymentStatus) filter.paymentStatus = query.paymentStatus;
  if (query.vehicleNumber) filter.vehicleNumber = new RegExp(escapeRegex(query.vehicleNumber), 'i');

  if (query.search) {
    const rx = new RegExp(escapeRegex(query.search), 'i');
    filter.$or = [{ challanNumber: rx }, { vehicleNumber: rx }, { projectNameManual: rx }, { invoiceNumber: rx }, { remarks: rx }];
  }

  return filter;
}

export const listSalesChallans = asyncHandler(async (req, res) => {
  const filter = buildSalesFilter(req.query);
  const { page, limit, skip } = parsePagination(req.query, 25, 500);
  const sortField = ['date', 'finalAmount', 'challanNumber', 'createdAt'].includes(req.query.sortBy)
    ? req.query.sortBy
    : 'date';
  const sortDir = req.query.sortOrder === 'asc' ? 1 : -1;

  const [challans, total, summaryAgg] = await Promise.all([
    SalesChallan.find(filter)
      .populate('company', 'companyName')
      .populate('project', 'projectName')
      .populate('suppliers', 'supplierName')
      .populate('materials', 'materialName unit')
      .populate('linkedPurchaseChallans', 'challanNumber finalAmount status')
      .sort({ [sortField]: sortDir, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    SalesChallan.countDocuments(filter),
    SalesChallan.aggregate([
      { $match: filter },
      {
        $group: {
          _id: null,
          totalSales: { $sum: '$finalAmount' },
          totalTaxable: { $sum: '$taxableAmount' },
          totalGst: { $sum: '$gstAmount' },
          totalQty: { $sum: '$totalQuantity' },
          totalMargin: { $sum: '$grossMargin' },
          totalOutstanding: { $sum: '$outstandingAmount' },
        },
      },
    ]),
  ]);

  res.json({
    success: true,
    data: challans,
    summary: summaryAgg[0] || {
      totalSales: 0,
      totalTaxable: 0,
      totalGst: 0,
      totalQty: 0,
      totalMargin: 0,
      totalOutstanding: 0,
    },
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
});

export const getSalesChallan = asyncHandler(async (req, res) => {
  const challan = await SalesChallan.findById(req.params.id)
    .populate('company', 'companyName gstin billingAddress state mobile email creditPeriod')
    .populate('project', 'projectName location')
    .populate('invoice', 'invoiceNumber invoiceDate finalAmount paymentStatus')
    .populate('linkedPurchaseChallans', 'challanNumber date supplier finalAmount paymentStatus status')
    .lean();

  if (!challan) throw new ApiError(404, 'Sales challan not found.');

  const items = await SalesChallanItem.find({ salesChallan: challan._id })
    .populate('supplier', 'supplierName state mobile')
    .populate('material', 'materialName category unit customUnit hsnCode')
    .populate('linkedPurchaseChallan', 'challanNumber date finalAmount paymentStatus')
    .lean();

  res.json({ success: true, data: { ...challan, items } });
});

export const cancelSalesChallan = asyncHandler(async (req, res) => {
  const { reason = 'Cancelled by user' } = req.body || {};

  const challan = await SalesChallan.findById(req.params.id);
  if (!challan) throw new ApiError(404, 'Sales challan not found.');
  if (challan.status === 'cancelled') throw new ApiError(400, 'Sales challan is already cancelled.');
  if (challan.billingStatus === 'billed') {
    throw new ApiError(409, `Cannot cancel challan already billed on invoice ${challan.invoiceNumber}. Cancel the invoice first.`);
  }
  if (challan.paidAmount > 0) {
    throw new ApiError(409, 'Cannot cancel challan with allocated payments. Reverse payments first.');
  }

  await withOptionalTransaction(async (session) => {
    await releaseLinkedPurchaseAllocations(challan._id, session);
    challan.status = 'cancelled';
    challan.cancellationReason = reason;
    challan.cancelledAt = new Date();
    challan.outstandingAmount = 0;
    await challan.save({ session: session || undefined });

    await SalesChallanItem.updateMany(
      { salesChallan: challan._id },
      { $set: { status: 'cancelled' } },
      { session: session || undefined }
    );
  });

  await logAudit({
    req,
    action: 'cancel',
    entityType: 'SalesChallan',
    entityId: challan._id,
    entityRef: challan.challanNumber,
    summary: `Cancelled Sales Challan ${challan.challanNumber}. Reason: ${reason}`,
  });

  res.json({ success: true, message: `Sales Challan ${challan.challanNumber} cancelled safely.` });
});

export const updateSalesChallanMeta = asyncHandler(async (req, res) => {
  const challan = await SalesChallan.findById(req.params.id);
  if (!challan) throw new ApiError(404, 'Sales challan not found.');
  if (challan.status === 'cancelled') throw new ApiError(400, 'Cannot edit a cancelled challan.');

  const { date, vehicleNumber, projectNameManual, remarks } = req.body;
  if (date) {
    challan.date = new Date(date);
    await SalesChallanItem.updateMany({ salesChallan: challan._id }, { $set: { date: challan.date } });
  }
  if (vehicleNumber) {
    challan.vehicleNumber = String(vehicleNumber).trim().toUpperCase();
    await SalesChallanItem.updateMany({ salesChallan: challan._id }, { $set: { vehicleNumber: challan.vehicleNumber } });
  }
  if (projectNameManual !== undefined) challan.projectNameManual = projectNameManual;
  if (remarks !== undefined) challan.remarks = remarks;

  await challan.save();

  await logAudit({
    req,
    action: 'update',
    entityType: 'SalesChallan',
    entityId: challan._id,
    entityRef: challan.challanNumber,
    summary: `Updated Sales Challan ${challan.challanNumber} metadata`,
  });

  res.json({ success: true, message: 'Sales challan updated.', data: challan });
});

export const exportSalesRegister = asyncHandler(async (req, res) => {
  const format = req.query.format === 'pdf' ? 'pdf' : 'csv';
  const filter = buildSalesFilter(req.query);
  const challans = await SalesChallan.find(filter)
    .select('date challanNumber company project projectNameManual suppliers materials vehicleNumber totalQuantity finalAmount gstAmount grossMargin billingStatus paymentStatus')
    .populate('company', 'companyName')
    .populate('project', 'projectName')
    .populate('suppliers', 'supplierName')
    .populate('materials', 'materialName')
    .sort({ date: -1 })
    .limit(10000)
    .lean();

  const columns = [
    { label: 'Date', width: 1, accessor: (r) => fmtDate(r.date) },
    { label: 'Challan No', width: 1.2, key: 'challanNumber' },
    { label: 'Company', width: 1.6, accessor: (r) => r.company?.companyName || '-' },
    { label: 'Project', width: 1.3, accessor: (r) => r.project?.projectName || r.projectNameManual || '-' },
    { label: 'Supplier', width: 1.3, accessor: (r) => (r.suppliers || []).map((s) => s.supplierName).join(', ') || '-' },
    { label: 'Material', width: 1.4, accessor: (r) => (r.materials || []).map((m) => m.materialName).join(', ') || '-' },
    { label: 'Vehicle', width: 1, key: 'vehicleNumber' },
    { label: 'Qty', width: 0.7, align: 'right', accessor: (r) => Number(r.totalQuantity || 0).toFixed(2) },
    { label: 'Total (Rs.)', width: 1.1, align: 'right', accessor: (r) => Number(r.finalAmount || 0).toFixed(2) },
    { label: 'Billing', width: 0.8, key: 'billingStatus' },
    { label: 'Payment', width: 0.8, key: 'paymentStatus' },
  ];

  await logAudit({ req, action: 'export', entityType: 'SalesChallan', summary: `Exported Sales Register (${format.toUpperCase()})` });

  if (format === 'pdf') {
    const config = await GstConfiguration.findOne({ singletonKey: 'default' }).select('+logoBinary').lean();
    const totalSales = challans.reduce((s, c) => s + (c.finalAmount || 0), 0);
    const totalGst = challans.reduce((s, c) => s + (c.gstAmount || 0), 0);
    return sendTablePdf(res, {
      filename: `sales_register_${new Date().toISOString().slice(0, 10)}.pdf`,
      title: 'SALES CHALLAN REGISTER',
      subtitle: `${req.query.fromDate || 'All'} to ${req.query.toDate || 'Present'}`,
      companyProfile: config,
      columns,
      rows: challans,
      summaryCards: [
        { label: 'Total Challans', value: challans.length },
        { label: 'Total Sales Value', value: fmtINR(totalSales) },
        { label: 'Total GST', value: fmtINR(totalGst) },
        { label: 'Total Margin', value: fmtINR(challans.reduce((s, c) => s + (c.grossMargin || 0), 0)) },
      ],
    });
  }

  return sendCsvResponse(res, `sales_register_${new Date().toISOString().slice(0, 10)}.csv`, columns, challans);
});
