import Decimal from 'decimal.js';
import { z } from 'zod';
import {
  SalesChallan,
  SalesChallanItem,
  SalesInvoice,
  Company,
  Project,
  GstConfiguration,
} from '../models/index.js';
import { withOptionalTransaction } from '../config/db.js';
import { ApiError, asyncHandler } from '../utils/apiError.js';
import {
  determineTaxType,
  computeDueDate,
  roundQty,
} from '../services/calculationEngine.js';
import { getNextSequenceNumber } from '../services/counterService.js';
import { parseDateRange, parsePagination, escapeRegex } from '../utils/sanitize.js';
import { sendInvoicePdf, fmtDate } from '../utils/pdfExport.js';
import { sendCsvResponse } from '../utils/csvExport.js';
import { logAudit } from '../utils/audit.js';

export const createInvoiceSchema = z.object({
  company: z.string().min(1, 'Company is required.'),
  project: z.string().optional().nullable().default(null),
  periodFrom: z.string().min(1, 'Period start date is required.'),
  periodTo: z.string().min(1, 'Period end date is required.'),
  invoiceDate: z.string().optional(),
  challanIds: z.array(z.string()).min(1, 'Select at least one unbilled challan.'),
  remarks: z.string().max(1000).optional().default(''),
});

function groupChallanItems(items, challanMap) {
  const groups = new Map();

  for (const item of items) {
    // Group by material + unit + selling rate + GST rate + GST mode (different rates kept separate!)
    const key = [
      String(item.material?._id || item.material),
      item.salesUnit || '',
      Number(item.sellingRate).toFixed(4),
      Number(item.salesGstRate).toFixed(2),
      item.salesGstMode || 'exclusive',
    ].join('|');

    if (!groups.has(key)) {
      groups.set(key, {
        material: item.material?._id || item.material,
        materialName: item.material?.materialName || 'Material',
        hsnCode: item.material?.hsnCode || '',
        unit: item.salesUnit || item.material?.unit || 'Ton',
        quantity: new Decimal(0),
        rate: item.sellingRate,
        gstRate: item.salesGstRate,
        gstMode: item.salesGstMode || 'exclusive',
        discountAmount: new Decimal(0),
        taxableAmount: new Decimal(0),
        cgstAmount: new Decimal(0),
        sgstAmount: new Decimal(0),
        igstAmount: new Decimal(0),
        gstAmount: new Decimal(0),
        transportCharges: new Decimal(0),
        otherCharges: new Decimal(0),
        totalAmount: new Decimal(0),
        challanNumberSet: new Set(),
      });
    }

    const g = groups.get(key);
    g.quantity = g.quantity.plus(item.salesQuantity || 0);
    g.discountAmount = g.discountAmount.plus(item.salesDiscountAmount || 0);
    g.taxableAmount = g.taxableAmount.plus(item.salesTaxableAmount || 0);
    g.cgstAmount = g.cgstAmount.plus(item.salesCgstAmount || 0);
    g.sgstAmount = g.sgstAmount.plus(item.salesSgstAmount || 0);
    g.igstAmount = g.igstAmount.plus(item.salesIgstAmount || 0);
    g.gstAmount = g.gstAmount.plus(item.salesGstAmount || 0);
    g.transportCharges = g.transportCharges.plus(item.transportCharges || 0);
    g.otherCharges = g.otherCharges.plus(item.otherCharges || 0);
    g.totalAmount = g.totalAmount.plus(item.salesTotal || 0);
    const ch = challanMap.get(String(item.salesChallan));
    if (ch?.challanNumber) g.challanNumberSet.add(ch.challanNumber);
  }

  return Array.from(groups.values()).map((g) => ({
    material: g.material,
    materialName: g.materialName,
    hsnCode: g.hsnCode,
    unit: g.unit,
    quantity: roundQty(g.quantity.toNumber()),
    rate: g.rate,
    gstRate: g.gstRate,
    gstMode: g.gstMode,
    discountAmount: g.discountAmount.toDecimalPlaces(2).toNumber(),
    taxableAmount: g.taxableAmount.toDecimalPlaces(2).toNumber(),
    cgstAmount: g.cgstAmount.toDecimalPlaces(2).toNumber(),
    sgstAmount: g.sgstAmount.toDecimalPlaces(2).toNumber(),
    igstAmount: g.igstAmount.toDecimalPlaces(2).toNumber(),
    gstAmount: g.gstAmount.toDecimalPlaces(2).toNumber(),
    transportCharges: g.transportCharges.toDecimalPlaces(2).toNumber(),
    otherCharges: g.otherCharges.toDecimalPlaces(2).toNumber(),
    totalAmount: g.totalAmount.toDecimalPlaces(2).toNumber(),
    challanNumbers: Array.from(g.challanNumberSet),
  }));
}

export const getUnbilledChallans = asyncHandler(async (req, res) => {
  const { company, project, fromDate, toDate } = req.query;
  if (!company) throw new ApiError(400, 'Company is required.');

  const query = {
    company,
    status: 'active',
    billingStatus: 'unbilled',
  };
  if (project) query.project = project;
  const dateRange = parseDateRange(fromDate, toDate);
  if (dateRange) query.date = dateRange;

  const challans = await SalesChallan.find(query)
    .populate('project', 'projectName')
    .sort({ date: 1, createdAt: 1 })
    .lean();

  const challanIds = challans.map((c) => c._id);
  const items = challanIds.length
    ? await SalesChallanItem.find({ salesChallan: { $in: challanIds }, status: 'active' })
        .populate('material', 'materialName hsnCode unit')
        .lean()
    : [];

  const challanMap = new Map(challans.map((c) => [String(c._id), c]));
  const groupedItems = groupChallanItems(items, challanMap);

  const previewTotals = groupedItems.reduce(
    (acc, g) => ({
      discountAmount: acc.discountAmount.plus(g.discountAmount),
      taxableAmount: acc.taxableAmount.plus(g.taxableAmount),
      cgstAmount: acc.cgstAmount.plus(g.cgstAmount),
      sgstAmount: acc.sgstAmount.plus(g.sgstAmount),
      igstAmount: acc.igstAmount.plus(g.igstAmount),
      gstAmount: acc.gstAmount.plus(g.gstAmount),
      transportCharges: acc.transportCharges.plus(g.transportCharges),
      otherCharges: acc.otherCharges.plus(g.otherCharges),
      finalAmount: acc.finalAmount.plus(g.totalAmount),
    }),
    {
      discountAmount: new Decimal(0),
      taxableAmount: new Decimal(0),
      cgstAmount: new Decimal(0),
      sgstAmount: new Decimal(0),
      igstAmount: new Decimal(0),
      gstAmount: new Decimal(0),
      transportCharges: new Decimal(0),
      otherCharges: new Decimal(0),
      finalAmount: new Decimal(0),
    }
  );

  res.json({
    success: true,
    data: {
      challans,
      groupedItems,
      totals: Object.fromEntries(
        Object.entries(previewTotals).map(([k, v]) => [k, v.toDecimalPlaces(2).toNumber()])
      ),
    },
  });
});

export const createInvoice = asyncHandler(async (req, res) => {
  const { company: companyId, project: projectId, periodFrom, periodTo, invoiceDate, challanIds, remarks } = req.body;

  const invoice = await withOptionalTransaction(async (session) => {
    const [config, company, project] = await Promise.all([
      GstConfiguration.findOne({ singletonKey: 'default' }).session(session || null).lean(),
      Company.findById(companyId).session(session || null).lean(),
      projectId ? Project.findById(projectId).session(session || null).lean() : null,
    ]);
    if (!company) throw new ApiError(404, 'Company not found.');

    const uniqueIds = [...new Set(challanIds)];
    const challans = await SalesChallan.find({
      _id: { $in: uniqueIds },
      company: company._id,
      status: 'active',
    })
      .populate('project', 'projectName')
      .session(session || null);

    if (challans.length !== uniqueIds.length) {
      throw new ApiError(400, 'One or more selected challans are invalid or do not belong to this company.');
    }

    const alreadyBilled = challans.filter((c) => c.billingStatus === 'billed');
    if (alreadyBilled.length > 0) {
      throw new ApiError(
        409,
        `Duplicate billing prevented. Already billed challan(s): ${alreadyBilled.map((c) => c.challanNumber).join(', ')}`
      );
    }

    const items = await SalesChallanItem.find({
      salesChallan: { $in: uniqueIds },
      status: 'active',
    })
      .populate('material', 'materialName hsnCode unit')
      .session(session || null)
      .lean();

    const challanMap = new Map(challans.map((c) => [String(c._id), c]));
    const groupedItems = groupChallanItems(items, challanMap);
    const invDate = invoiceDate ? new Date(invoiceDate) : new Date();
    const dueDate = computeDueDate(invDate, company.creditPeriod ?? config?.defaultCreditDays ?? 30);
    const taxType = determineTaxType(config?.state || 'Gujarat', company.state);
    const invoiceNumber = await getNextSequenceNumber('sales_invoice', invDate, session);

    let grossAmount = new Decimal(0);
    let discountAmount = new Decimal(0);
    let taxableAmount = new Decimal(0);
    let gstAmount = new Decimal(0);
    let cgstAmount = new Decimal(0);
    let sgstAmount = new Decimal(0);
    let igstAmount = new Decimal(0);
    let transportCharges = new Decimal(0);
    let otherCharges = new Decimal(0);
    let totalPreRound = new Decimal(0);
    let prePaidAmount = new Decimal(0);

    for (const c of challans) {
      grossAmount = grossAmount.plus(c.grossAmount || 0);
      discountAmount = discountAmount.plus(c.discountAmount || 0);
      taxableAmount = taxableAmount.plus(c.taxableAmount || 0);
      gstAmount = gstAmount.plus(c.gstAmount || 0);
      cgstAmount = cgstAmount.plus(c.cgstAmount || 0);
      sgstAmount = sgstAmount.plus(c.sgstAmount || 0);
      igstAmount = igstAmount.plus(c.igstAmount || 0);
      transportCharges = transportCharges.plus(c.transportCharges || 0);
      otherCharges = otherCharges.plus(c.otherCharges || 0);
      totalPreRound = totalPreRound.plus(c.finalAmount || 0);
      prePaidAmount = prePaidAmount.plus(c.paidAmount || 0);
    }

    const roundOffEnabled = config?.invoiceSettings?.roundOffInvoice !== false;
    const rawFinal = totalPreRound.toDecimalPlaces(2);
    const finalDecimal = roundOffEnabled ? rawFinal.toDecimalPlaces(0) : rawFinal;
    const roundOffAmount = finalDecimal.minus(rawFinal).toDecimalPlaces(2).toNumber();
    const finalAmount = finalDecimal.toNumber();
    const paidAmount = prePaidAmount.toDecimalPlaces(2).toNumber();
    const outstandingAmount = Decimal.max(0, finalDecimal.minus(paidAmount)).toDecimalPlaces(2).toNumber();

    const challanRefs = challans.map((c) => ({
      challan: c._id,
      challanNumber: c.challanNumber,
      date: c.date,
      vehicleNumber: c.vehicleNumber,
      projectName: c.project?.projectName || c.projectNameManual || '',
      amount: c.finalAmount,
    }));

    const [created] = await SalesInvoice.create(
      [
        {
          invoiceNumber,
          invoiceDate: invDate,
          periodFrom: new Date(periodFrom),
          periodTo: new Date(periodTo),
          dueDate,
          company: company._id,
          project: project?._id || null,
          projectNameSnapshot: project?.projectName || '',
          companySnapshot: {
            companyName: company.companyName,
            gstin: company.gstin,
            billingAddress: company.billingAddress,
            state: company.state,
            mobile: company.mobile,
            email: company.email,
          },
          taxType,
          challans: uniqueIds,
          challanRefs,
          groupedItems,
          grossAmount: grossAmount.toDecimalPlaces(2).toNumber(),
          discountAmount: discountAmount.toDecimalPlaces(2).toNumber(),
          taxableAmount: taxableAmount.toDecimalPlaces(2).toNumber(),
          gstAmount: gstAmount.toDecimalPlaces(2).toNumber(),
          cgstAmount: cgstAmount.toDecimalPlaces(2).toNumber(),
          sgstAmount: sgstAmount.toDecimalPlaces(2).toNumber(),
          igstAmount: igstAmount.toDecimalPlaces(2).toNumber(),
          transportCharges: transportCharges.toDecimalPlaces(2).toNumber(),
          otherCharges: otherCharges.toDecimalPlaces(2).toNumber(),
          roundOffAmount,
          finalAmount,
          paidAmount,
          outstandingAmount,
          paymentStatus: paidAmount >= finalAmount ? 'paid' : paidAmount > 0 ? 'partial' : 'unpaid',
          remarks: remarks || '',
          createdBy: req.user?._id || null,
        },
      ],
      { session: session || undefined }
    );

    await SalesChallan.updateMany(
      { _id: { $in: uniqueIds } },
      { $set: { billingStatus: 'billed', invoice: created._id, invoiceNumber: created.invoiceNumber } },
      { session: session || undefined }
    );

    return created;
  });

  await logAudit({
    req,
    action: 'create',
    entityType: 'SalesInvoice',
    entityId: invoice._id,
    entityRef: invoice.invoiceNumber,
    summary: `Generated monthly invoice ${invoice.invoiceNumber} for ${invoice.companySnapshot.companyName} (${invoice.challans.length} challans, Rs.${invoice.finalAmount})`,
  });

  res.status(201).json({
    success: true,
    message: `Invoice ${invoice.invoiceNumber} generated successfully.`,
    data: invoice,
  });
});

export const listInvoices = asyncHandler(async (req, res) => {
  const { company, paymentStatus, status = 'active', search, fromDate, toDate } = req.query;
  const query = {};
  if (status !== 'all') query.status = status;
  if (company) query.company = company;
  if (paymentStatus) query.paymentStatus = paymentStatus;
  const dateRange = parseDateRange(fromDate, toDate);
  if (dateRange) query.invoiceDate = dateRange;
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    query.$or = [{ invoiceNumber: rx }, { 'companySnapshot.companyName': rx }, { projectNameSnapshot: rx }];
  }

  const { page, limit, skip } = parsePagination(req.query, 25);
  const [items, total] = await Promise.all([
    SalesInvoice.find(query)
      .populate('company', 'companyName')
      .populate('project', 'projectName')
      .sort({ invoiceDate: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    SalesInvoice.countDocuments(query),
  ]);

  res.json({ success: true, data: items, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
});

export const getInvoice = asyncHandler(async (req, res) => {
  const invoice = await SalesInvoice.findById(req.params.id)
    .populate('company', 'companyName gstin billingAddress state mobile email creditPeriod')
    .populate('project', 'projectName location')
    .lean();
  if (!invoice) throw new ApiError(404, 'Invoice not found.');
  const companyProfile = await GstConfiguration.findOne({ singletonKey: 'default' }).select('+logoBinary').lean();
  res.json({ success: true, data: { ...invoice, companyProfile } });
});

export const downloadInvoicePdf = asyncHandler(async (req, res) => {
  const invoice = await SalesInvoice.findById(req.params.id).populate('company').lean();
  if (!invoice) throw new ApiError(404, 'Invoice not found.');
  const companyProfile = await GstConfiguration.findOne({ singletonKey: 'default' }).select('+logoBinary').lean();
  await logAudit({ req, action: 'export', entityType: 'SalesInvoice', entityId: invoice._id, entityRef: invoice.invoiceNumber, summary: `Exported Invoice PDF ${invoice.invoiceNumber}` });
  sendInvoicePdf(res, { invoice, companyProfile });
});

export const downloadInvoiceCsv = asyncHandler(async (req, res) => {
  const invoice = await SalesInvoice.findById(req.params.id).lean();
  if (!invoice) throw new ApiError(404, 'Invoice not found.');
  const columns = [
    { label: 'Invoice No', accessor: () => invoice.invoiceNumber },
    { label: 'Invoice Date', accessor: () => fmtDate(invoice.invoiceDate) },
    { label: 'Material', key: 'materialName' },
    { label: 'HSN', key: 'hsnCode' },
    { label: 'Qty', key: 'quantity' },
    { label: 'Unit', key: 'unit' },
    { label: 'Rate', key: 'rate' },
    { label: 'Taxable', key: 'taxableAmount' },
    { label: 'Discount', key: 'discountAmount' },
    { label: 'GST %', key: 'gstRate' },
    { label: 'CGST', key: 'cgstAmount' },
    { label: 'SGST', key: 'sgstAmount' },
    { label: 'IGST', key: 'igstAmount' },
    { label: 'Total', key: 'totalAmount' },
    { label: 'Challans', accessor: (r) => (r.challanNumbers || []).join(' | ') },
  ];
  sendCsvResponse(res, `${invoice.invoiceNumber}.csv`, columns, invoice.groupedItems || []);
});

export const cancelInvoice = asyncHandler(async (req, res) => {
  const { reason = 'Cancelled by user' } = req.body || {};
  const invoice = await SalesInvoice.findById(req.params.id);
  if (!invoice) throw new ApiError(404, 'Invoice not found.');
  if (invoice.status === 'cancelled') throw new ApiError(400, 'Invoice is already cancelled.');
  if (invoice.paidAmount > 0) {
    throw new ApiError(409, 'Cannot cancel an invoice with recorded payments. Reverse payments first.');
  }

  await withOptionalTransaction(async (session) => {
    invoice.status = 'cancelled';
    invoice.cancellationReason = reason;
    invoice.cancelledAt = new Date();
    invoice.outstandingAmount = 0;
    await invoice.save({ session: session || undefined });

    await SalesChallan.updateMany(
      { _id: { $in: invoice.challans } },
      { $set: { billingStatus: 'unbilled', invoice: null, invoiceNumber: '' } },
      { session: session || undefined }
    );
  });

  await logAudit({
    req,
    action: 'cancel',
    entityType: 'SalesInvoice',
    entityId: invoice._id,
    entityRef: invoice.invoiceNumber,
    summary: `Cancelled Invoice ${invoice.invoiceNumber} and released ${invoice.challans.length} challan(s) back to unbilled`,
  });

  res.json({ success: true, message: `Invoice ${invoice.invoiceNumber} cancelled and challans released.` });
});
