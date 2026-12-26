import Decimal from 'decimal.js';
import { z } from 'zod';
import {
  PurchaseChallan,
  PurchaseChallanItem,
  Supplier,
  Material,
  GstConfiguration,
} from '../models/index.js';
import { withOptionalTransaction } from '../config/db.js';
import { ApiError, asyncHandler } from '../utils/apiError.js';
import {
  calculateLineAmount,
  aggregateTotals,
  determineTaxType,
  computeDueDate,
  roundQty,
} from '../services/calculationEngine.js';
import { getNextSequenceNumber } from '../services/counterService.js';
import { parseDateRange, parsePagination, escapeRegex } from '../utils/sanitize.js';
import { sendCsvResponse } from '../utils/csvExport.js';
import { sendTablePdf, fmtDate, fmtINR } from '../utils/pdfExport.js';
import { logAudit } from '../utils/audit.js';

const purchaseItemSchema = z.object({
  material: z.string().min(1, 'Material is required.'),
  quantity: z.coerce.number().positive('Quantity must be greater than 0.'),
  unit: z.string().max(40).optional().default('Ton'),
  purchaseRate: z.coerce.number().min(0, 'Purchase rate cannot be negative.'),
  gstRate: z.coerce.number().min(0).max(100).optional().default(0),
  gstMode: z.enum(['exclusive', 'inclusive']).optional().default('exclusive'),
  discountType: z.enum(['none', 'fixed', 'percentage']).optional().default('none'),
  discountValue: z.coerce.number().min(0).optional().default(0),
  freightCharges: z.coerce.number().min(0).optional().default(0),
  otherCharges: z.coerce.number().min(0).optional().default(0),
});

export const createPurchaseChallanSchema = z.object({
  date: z.string().min(1, 'Date is required.'),
  supplier: z.string().min(1, 'Supplier is required.'),
  supplierChallanRef: z.string().max(80).optional().default(''),
  project: z.string().optional().nullable().default(null),
  projectNameManual: z.string().max(160).optional().default(''),
  vehicleNumber: z.string().max(40).optional().default(''),
  remarks: z.string().max(1000).optional().default(''),
  items: z.array(purchaseItemSchema).min(1, 'At least one material item is required.'),
});

export const updatePurchaseMetaSchema = z.object({
  date: z.string().min(1).optional(),
  vehicleNumber: z.string().max(40).trim().optional(),
  supplierChallanRef: z.string().max(80).optional(),
  projectNameManual: z.string().max(160).optional(),
  remarks: z.string().max(1000).optional(),
});

export const createPurchaseChallan = asyncHandler(async (req, res) => {
  const payload = req.body;

  const created = await withOptionalTransaction(async (session) => {
    const [config, supplier] = await Promise.all([
      GstConfiguration.findOne({ singletonKey: 'default' }).session(session || null).lean(),
      Supplier.findById(payload.supplier).session(session || null).lean(),
    ]);
    if (!supplier) throw new ApiError(404, 'Selected supplier not found.');

    const challanDate = new Date(payload.date);
    if (Number.isNaN(challanDate.getTime())) throw new ApiError(400, 'Invalid date.');

    const businessState = config?.state || 'Gujarat';
    const taxType = determineTaxType(businessState, supplier.state);
    const challanNumber = await getNextSequenceNumber('purchase_challan', challanDate, session);
    const dueDate = computeDueDate(challanDate, supplier.creditPeriod ?? 30);

    const materialIds = [...new Set(payload.items.map((i) => i.material))];
    const materialDocs = await Material.find({ _id: { $in: materialIds } }).session(session || null).lean();
    const materialMap = new Map(materialDocs.map((m) => [String(m._id), m]));

    const calcs = [];
    const preparedItems = [];
    for (let idx = 0; idx < payload.items.length; idx++) {
      const raw = payload.items[idx];
      const mat = materialMap.get(String(raw.material));
      if (!mat) throw new ApiError(400, `Item #${idx + 1}: Material not found.`);

      const calc = calculateLineAmount({
        quantity: raw.quantity,
        rate: raw.purchaseRate,
        gstRate: raw.gstRate ?? 0,
        gstMode: raw.gstMode || 'exclusive',
        discountType: raw.discountType || 'none',
        discountValue: raw.discountValue ?? 0,
        taxType,
        transportCharges: raw.freightCharges ?? 0,
        otherCharges: raw.otherCharges ?? 0,
      });

      calcs.push(calc);
      preparedItems.push({
        date: challanDate,
        supplier: supplier._id,
        material: mat._id,
        project: payload.project || null,
        projectNameManual: payload.projectNameManual || '',
        vehicleNumber: (payload.vehicleNumber || '').toUpperCase(),
        quantity: roundQty(raw.quantity),
        allocatedQuantity: 0,
        unit: raw.unit || mat.unit,
        purchaseRate: raw.purchaseRate,
        gstRate: raw.gstRate ?? 0,
        gstMode: raw.gstMode || 'exclusive',
        discountType: raw.discountType || 'none',
        discountValue: raw.discountValue ?? 0,
        taxType,
        freightCharges: calc.transportCharges,
        otherCharges: calc.otherCharges,
        grossAmount: calc.grossAmount,
        discountAmount: calc.discountAmount,
        taxableAmount: calc.taxableAmount,
        gstAmount: calc.gstAmount,
        cgstAmount: calc.cgstAmount,
        sgstAmount: calc.sgstAmount,
        igstAmount: calc.igstAmount,
        finalAmount: calc.finalAmount,
        sourceType: 'independent',
      });
    }

    const totals = aggregateTotals(calcs);
    const totalQty = preparedItems.reduce((s, i) => s.plus(i.quantity), new Decimal(0)).toNumber();

    const [challan] = await PurchaseChallan.create(
      [
        {
          challanNumber,
          supplierChallanRef: payload.supplierChallanRef || '',
          date: challanDate,
          supplier: supplier._id,
          project: payload.project || null,
          projectNameManual: payload.projectNameManual || '',
          vehicleNumber: (payload.vehicleNumber || '').toUpperCase(),
          taxType,
          sourceType: 'independent',
          grossAmount: totals.grossAmount,
          discountAmount: totals.discountAmount,
          taxableAmount: totals.taxableAmount,
          gstAmount: totals.gstAmount,
          cgstAmount: totals.cgstAmount,
          sgstAmount: totals.sgstAmount,
          igstAmount: totals.igstAmount,
          freightCharges: totals.transportCharges,
          otherCharges: totals.otherCharges,
          finalAmount: totals.finalAmount,
          itemCount: preparedItems.length,
          totalQuantity: roundQty(totalQty),
          materials: materialIds,
          paidAmount: 0,
          outstandingAmount: totals.finalAmount,
          dueDate,
          paymentStatus: totals.finalAmount === 0 ? 'paid' : 'unpaid',
          remarks: payload.remarks || '',
          createdBy: req.user?._id || null,
        },
      ],
      { session: session || undefined }
    );

    await PurchaseChallanItem.insertMany(
      preparedItems.map((i) => ({ ...i, purchaseChallan: challan._id })),
      { session: session || undefined }
    );

    return challan;
  });

  await logAudit({
    req,
    action: 'create',
    entityType: 'PurchaseChallan',
    entityId: created._id,
    entityRef: created.challanNumber,
    summary: `Created Independent Purchase Challan ${created.challanNumber} (Total: Rs.${created.finalAmount})`,
  });

  res.status(201).json({
    success: true,
    message: `Purchase Challan ${created.challanNumber} created successfully.`,
    data: created,
  });
});

/**
 * Returns purchase challan items with unallocated remaining quantity for linking inside Sales Entry.
 */
export const getAvailablePurchaseItems = asyncHandler(async (req, res) => {
  const { supplierId, materialId } = req.query;
  const query = { status: 'active' };
  if (supplierId) query.supplier = supplierId;
  if (materialId) query.material = materialId;

  const items = await PurchaseChallanItem.find(query)
    .populate('purchaseChallan', 'challanNumber date vehicleNumber sourceType')
    .populate('supplier', 'supplierName state')
    .populate('material', 'materialName unit')
    .sort({ date: -1 })
    .limit(100)
    .lean();

  const available = items
    .map((item) => {
      const remainingQty = roundQty(new Decimal(item.quantity).minus(item.allocatedQuantity || 0).toNumber());
      return { ...item, remainingQty };
    })
    .filter((i) => i.remainingQty > 0);

  res.json({ success: true, data: available });
});

function buildPurchaseFilter(query = {}) {
  const filter = {};
  if (query.status === 'all') {
    // all
  } else if (query.status === 'cancelled') {
    filter.status = 'cancelled';
  } else {
    filter.status = 'active';
  }

  const dateRange = parseDateRange(query.fromDate, query.toDate);
  if (dateRange) filter.date = dateRange;

  if (query.supplier) filter.supplier = query.supplier;
  if (query.project) filter.project = query.project;
  if (query.material) filter.materials = query.material;
  if (query.sourceType) filter.sourceType = query.sourceType;
  if (query.paymentStatus) filter.paymentStatus = query.paymentStatus;
  if (query.vehicleNumber) filter.vehicleNumber = new RegExp(escapeRegex(query.vehicleNumber), 'i');

  if (query.search) {
    const rx = new RegExp(escapeRegex(query.search), 'i');
    filter.$or = [{ challanNumber: rx }, { supplierChallanRef: rx }, { vehicleNumber: rx }, { projectNameManual: rx }, { remarks: rx }];
  }

  return filter;
}

export const listPurchaseChallans = asyncHandler(async (req, res) => {
  const filter = buildPurchaseFilter(req.query);
  const { page, limit, skip } = parsePagination(req.query, 25, 500);
  const sortField = ['date', 'finalAmount', 'challanNumber', 'createdAt'].includes(req.query.sortBy)
    ? req.query.sortBy
    : 'date';
  const sortDir = req.query.sortOrder === 'asc' ? 1 : -1;

  const [challans, total, summaryAgg] = await Promise.all([
    PurchaseChallan.find(filter)
      .populate('supplier', 'supplierName')
      .populate('project', 'projectName')
      .populate('materials', 'materialName unit')
      .populate('linkedSalesChallans', 'challanNumber')
      .populate('linkedCompanies', 'companyName')
      .sort({ [sortField]: sortDir, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    PurchaseChallan.countDocuments(filter),
    PurchaseChallan.aggregate([
      { $match: filter },
      {
        $group: {
          _id: null,
          totalPurchases: { $sum: '$finalAmount' },
          totalTaxable: { $sum: '$taxableAmount' },
          totalGst: { $sum: '$gstAmount' },
          totalQty: { $sum: '$totalQuantity' },
          totalOutstanding: { $sum: '$outstandingAmount' },
        },
      },
    ]),
  ]);

  res.json({
    success: true,
    data: challans,
    summary: summaryAgg[0] || {
      totalPurchases: 0,
      totalTaxable: 0,
      totalGst: 0,
      totalQty: 0,
      totalOutstanding: 0,
    },
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
});

export const getPurchaseChallan = asyncHandler(async (req, res) => {
  const challan = await PurchaseChallan.findById(req.params.id)
    .populate('supplier', 'supplierName gstin address state mobile email creditPeriod')
    .populate('project', 'projectName location')
    .populate('linkedSalesChallans', 'challanNumber date company vehicleNumber finalAmount')
    .populate('linkedCompanies', 'companyName')
    .lean();

  if (!challan) throw new ApiError(404, 'Purchase challan not found.');

  const items = await PurchaseChallanItem.find({ purchaseChallan: challan._id })
    .populate('material', 'materialName category unit customUnit hsnCode')
    .populate('linkedSalesAllocations.salesChallan', 'challanNumber date vehicleNumber')
    .populate('linkedSalesAllocations.company', 'companyName')
    .lean();

  res.json({ success: true, data: { ...challan, items } });
});

export const updatePurchaseChallan = asyncHandler(async (req, res) => {
  const challan = await PurchaseChallan.findById(req.params.id);
  if (!challan) throw new ApiError(404, 'Purchase challan not found.');
  if (challan.status === 'cancelled') throw new ApiError(400, 'Cannot edit a cancelled purchase challan.');

  const { date, vehicleNumber, supplierChallanRef, projectNameManual, remarks } = req.body;
  if (date) {
    challan.date = new Date(date);
    await PurchaseChallanItem.updateMany({ purchaseChallan: challan._id }, { $set: { date: challan.date } });
  }
  if (vehicleNumber !== undefined) {
    challan.vehicleNumber = String(vehicleNumber).trim().toUpperCase();
    await PurchaseChallanItem.updateMany({ purchaseChallan: challan._id }, { $set: { vehicleNumber: challan.vehicleNumber } });
  }
  if (supplierChallanRef !== undefined) challan.supplierChallanRef = supplierChallanRef;
  if (projectNameManual !== undefined) challan.projectNameManual = projectNameManual;
  if (remarks !== undefined) challan.remarks = remarks;

  await challan.save();

  await logAudit({
    req,
    action: 'update',
    entityType: 'PurchaseChallan',
    entityId: challan._id,
    entityRef: challan.challanNumber,
    summary: `Updated Purchase Challan ${challan.challanNumber}`,
  });

  res.json({ success: true, message: 'Purchase challan updated.', data: challan });
});

export const cancelPurchaseChallan = asyncHandler(async (req, res) => {
  const { reason = 'Cancelled by user' } = req.body || {};
  const challan = await PurchaseChallan.findById(req.params.id);
  if (!challan) throw new ApiError(404, 'Purchase challan not found.');
  if (challan.status === 'cancelled') throw new ApiError(400, 'Already cancelled.');
  if (challan.paidAmount > 0) {
    throw new ApiError(409, 'Cannot cancel purchase challan with recorded payments.');
  }
  if ((challan.linkedSalesChallans || []).length > 0 && challan.sourceType === 'independent') {
    throw new ApiError(409, 'This purchase is allocated to sales challan(s). Cancel or unlink the sales challan first.');
  }
  if (challan.sourceType === 'linked_sales') {
    throw new ApiError(409, 'This purchase is auto-linked to a sales challan. Cancel the linked sales challan to reverse both safely.');
  }

  challan.status = 'cancelled';
  challan.cancellationReason = reason;
  challan.cancelledAt = new Date();
  challan.outstandingAmount = 0;
  await challan.save();

  await PurchaseChallanItem.updateMany({ purchaseChallan: challan._id }, { $set: { status: 'cancelled' } });

  await logAudit({
    req,
    action: 'cancel',
    entityType: 'PurchaseChallan',
    entityId: challan._id,
    entityRef: challan.challanNumber,
    summary: `Cancelled Purchase Challan ${challan.challanNumber}. Reason: ${reason}`,
  });

  res.json({ success: true, message: `Purchase Challan ${challan.challanNumber} cancelled safely.` });
});

export const exportPurchaseRegister = asyncHandler(async (req, res) => {
  const format = req.query.format === 'pdf' ? 'pdf' : 'csv';
  const filter = buildPurchaseFilter(req.query);
  const challans = await PurchaseChallan.find(filter)
    .select('date challanNumber supplier linkedCompanies project projectNameManual materials vehicleNumber totalQuantity finalAmount gstAmount outstandingAmount sourceType paymentStatus')
    .populate('supplier', 'supplierName')
    .populate('project', 'projectName')
    .populate('materials', 'materialName')
    .populate('linkedCompanies', 'companyName')
    .sort({ date: -1 })
    .limit(10000)
    .lean();

  const columns = [
    { label: 'Date', width: 1, accessor: (r) => fmtDate(r.date) },
    { label: 'Purchase No', width: 1.2, key: 'challanNumber' },
    { label: 'Supplier', width: 1.6, accessor: (r) => r.supplier?.supplierName || '-' },
    { label: 'Linked Co.', width: 1.4, accessor: (r) => (r.linkedCompanies || []).map((c) => c.companyName).join(', ') || '-' },
    { label: 'Project', width: 1.2, accessor: (r) => r.project?.projectName || r.projectNameManual || '-' },
    { label: 'Material', width: 1.4, accessor: (r) => (r.materials || []).map((m) => m.materialName).join(', ') || '-' },
    { label: 'Vehicle', width: 1, accessor: (r) => r.vehicleNumber || '-' },
    { label: 'Qty', width: 0.7, align: 'right', accessor: (r) => Number(r.totalQuantity || 0).toFixed(2) },
    { label: 'Total (Rs.)', width: 1.1, align: 'right', accessor: (r) => Number(r.finalAmount || 0).toFixed(2) },
    { label: 'Source', width: 0.9, key: 'sourceType' },
    { label: 'Payment', width: 0.8, key: 'paymentStatus' },
  ];

  await logAudit({ req, action: 'export', entityType: 'PurchaseChallan', summary: `Exported Purchase Register (${format.toUpperCase()})` });

  if (format === 'pdf') {
    const config = await GstConfiguration.findOne({ singletonKey: 'default' }).select('+logoBinary').lean();
    const total = challans.reduce((s, c) => s + (c.finalAmount || 0), 0);
    return sendTablePdf(res, {
      filename: `purchase_register_${new Date().toISOString().slice(0, 10)}.pdf`,
      title: 'PURCHASE CHALLAN REGISTER',
      subtitle: `${req.query.fromDate || 'All'} to ${req.query.toDate || 'Present'}`,
      companyProfile: config,
      columns,
      rows: challans,
      summaryCards: [
        { label: 'Total Challans', value: challans.length },
        { label: 'Total Purchases', value: fmtINR(total) },
        { label: 'Total GST', value: fmtINR(challans.reduce((s, c) => s + (c.gstAmount || 0), 0)) },
        { label: 'Outstanding', value: fmtINR(challans.reduce((s, c) => s + (c.outstandingAmount || 0), 0)) },
      ],
    });
  }

  return sendCsvResponse(res, `purchase_register_${new Date().toISOString().slice(0, 10)}.csv`, columns, challans);
});
