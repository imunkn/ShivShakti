import Decimal from 'decimal.js';
import { z } from 'zod';
import {
  Payment,
  PaymentAllocation,
  SalesInvoice,
  SalesChallan,
  PurchaseChallan,
  Company,
  Supplier,
} from '../models/index.js';
import { withOptionalTransaction } from '../config/db.js';
import { ApiError, asyncHandler } from '../utils/apiError.js';
import { computeOutstandingAndStatus } from '../services/calculationEngine.js';
import { getNextSequenceNumber } from '../services/counterService.js';
import { parseDateRange, parsePagination, escapeRegex } from '../utils/sanitize.js';
import { logAudit } from '../utils/audit.js';

const allocationInputSchema = z.object({
  targetType: z.enum(['sales_invoice', 'sales_challan', 'purchase_challan']),
  targetId: z.string().min(1),
  amount: z.coerce.number().positive('Allocation amount must be greater than 0.'),
});

export const createPaymentSchema = z.object({
  direction: z.enum(['receive', 'make']),
  company: z.string().optional().nullable().default(null),
  supplier: z.string().optional().nullable().default(null),
  date: z.string().min(1, 'Payment date is required.'),
  amount: z.coerce.number().positive('Payment amount must be greater than 0.'),
  mode: z.enum(['cash', 'upi', 'bank_transfer', 'cheque', 'other']).optional().default('bank_transfer'),
  referenceNumber: z.string().max(100).optional().default(''),
  idempotencyKey: z.string().max(120).optional().default(''),
  remarks: z.string().max(1000).optional().default(''),
  allocations: z.array(allocationInputSchema).optional().default([]),
});

async function recalculateTargetBalance(targetType, targetId, session = null) {
  const matchField =
    targetType === 'sales_invoice'
      ? 'salesInvoice'
      : targetType === 'sales_challan'
        ? 'salesChallan'
        : 'purchaseChallan';

  const Model =
    targetType === 'sales_invoice'
      ? SalesInvoice
      : targetType === 'sales_challan'
        ? SalesChallan
        : PurchaseChallan;

  const doc = await Model.findById(targetId).session(session || null);
  if (!doc) return;

  const allocs = await PaymentAllocation.find({
    [matchField]: targetId,
    status: 'active',
  })
    .session(session || null)
    .lean();

  const paid = allocs.reduce((s, a) => s.plus(a.amount || 0), new Decimal(0)).toDecimalPlaces(2).toNumber();
  const { outstandingAmount, paymentStatus } = computeOutstandingAndStatus(
    doc.finalAmount,
    paid,
    doc.dueDate || null
  );

  doc.paidAmount = paid;
  doc.outstandingAmount = outstandingAmount;
  doc.paymentStatus = paymentStatus;
  await doc.save({ session: session || undefined });
}

export const createPayment = asyncHandler(async (req, res) => {
  const payload = req.body;
  const partyType = payload.direction === 'receive' ? 'company' : 'supplier';

  if (partyType === 'company' && !payload.company) {
    throw new ApiError(400, 'Company is required when receiving payment.');
  }
  if (partyType === 'supplier' && !payload.supplier) {
    throw new ApiError(400, 'Supplier is required when making payment.');
  }

  // Duplicate prevention via idempotencyKey
  if (payload.idempotencyKey) {
    const existing = await Payment.findOne({ idempotencyKey: payload.idempotencyKey }).lean();
    if (existing) {
      throw new ApiError(409, `Duplicate payment prevented (already recorded as ${existing.paymentNumber}).`);
    }
  }

  // Duplicate prevention via identical party + referenceNumber + amount + date (when ref provided)
  const payDate = new Date(payload.date);
  if (Number.isNaN(payDate.getTime())) throw new ApiError(400, 'Invalid payment date.');
  if (payload.referenceNumber && payload.referenceNumber.trim()) {
    const dayStart = new Date(payDate);
    dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(payDate);
    dayEnd.setHours(23, 59, 59, 999);
    const dupQuery = {
      direction: payload.direction,
      status: 'active',
      amount: payload.amount,
      referenceNumber: payload.referenceNumber.trim(),
      date: { $gte: dayStart, $lte: dayEnd },
      ...(partyType === 'company' ? { company: payload.company } : { supplier: payload.supplier }),
    };
    const dup = await Payment.findOne(dupQuery).lean();
    if (dup) {
      throw new ApiError(
        409,
        `Possible duplicate payment detected matching ${dup.paymentNumber} with same reference number, amount, and date.`
      );
    }
  }

  const totalAllocated = (payload.allocations || [])
    .reduce((s, a) => s.plus(a.amount), new Decimal(0))
    .toDecimalPlaces(2);

  if (totalAllocated.gt(new Decimal(payload.amount))) {
    throw new ApiError(400, 'Total allocated amount cannot exceed the payment amount.');
  }

  const created = await withOptionalTransaction(async (session) => {
    const seqType = payload.direction === 'receive' ? 'payment_receive' : 'payment_made';
    const paymentNumber = await getNextSequenceNumber(seqType, payDate, session);

    const unallocatedAmount = new Decimal(payload.amount).minus(totalAllocated).toDecimalPlaces(2).toNumber();

    const [payment] = await Payment.create(
      [
        {
          paymentNumber,
          direction: payload.direction,
          partyType,
          company: partyType === 'company' ? payload.company : null,
          supplier: partyType === 'supplier' ? payload.supplier : null,
          date: payDate,
          amount: new Decimal(payload.amount).toDecimalPlaces(2).toNumber(),
          allocatedAmount: totalAllocated.toNumber(),
          unallocatedAmount,
          isAdvance: totalAllocated.isZero() || unallocatedAmount > 0,
          mode: payload.mode || 'bank_transfer',
          referenceNumber: payload.referenceNumber?.trim() || '',
          ...(payload.idempotencyKey ? { idempotencyKey: payload.idempotencyKey } : {}),
          remarks: payload.remarks || '',
          createdBy: req.user?._id || null,
        },
      ],
      { session: session || undefined }
    );

    for (const alloc of payload.allocations || []) {
      const allocData = {
        payment: payment._id,
        direction: payload.direction,
        targetType: alloc.targetType,
        amount: new Decimal(alloc.amount).toDecimalPlaces(2).toNumber(),
        date: payDate,
        status: 'active',
      };

      if (alloc.targetType === 'sales_invoice') {
        const inv = await SalesInvoice.findById(alloc.targetId).session(session || null);
        if (!inv || inv.status !== 'active') throw new ApiError(404, 'Selected invoice not found or cancelled.');
        if (String(inv.company) !== String(payload.company)) {
          throw new ApiError(400, 'Invoice does not belong to the selected company.');
        }
        allocData.salesInvoice = inv._id;
        await PaymentAllocation.create([allocData], { session: session || undefined });
        await recalculateTargetBalance('sales_invoice', inv._id, session);
      } else if (alloc.targetType === 'sales_challan') {
        const sc = await SalesChallan.findById(alloc.targetId).session(session || null);
        if (!sc || sc.status !== 'active') throw new ApiError(404, 'Selected sales challan not found or cancelled.');
        if (String(sc.company) !== String(payload.company)) {
          throw new ApiError(400, 'Sales challan does not belong to the selected company.');
        }
        allocData.salesChallan = sc._id;
        await PaymentAllocation.create([allocData], { session: session || undefined });
        await recalculateTargetBalance('sales_challan', sc._id, session);
      } else if (alloc.targetType === 'purchase_challan') {
        const pc = await PurchaseChallan.findById(alloc.targetId).session(session || null);
        if (!pc || pc.status !== 'active') throw new ApiError(404, 'Selected purchase challan not found or cancelled.');
        if (String(pc.supplier) !== String(payload.supplier)) {
          throw new ApiError(400, 'Purchase challan does not belong to the selected supplier.');
        }
        allocData.purchaseChallan = pc._id;
        await PaymentAllocation.create([allocData], { session: session || undefined });
        await recalculateTargetBalance('purchase_challan', pc._id, session);
      }
    }

    return payment;
  });

  await logAudit({
    req,
    action: 'create',
    entityType: 'Payment',
    entityId: created._id,
    entityRef: created.paymentNumber,
    summary: `${payload.direction === 'receive' ? 'Received' : 'Made'} payment ${created.paymentNumber} of Rs.${created.amount} (${created.mode})`,
  });

  res.status(201).json({
    success: true,
    message: `Payment ${created.paymentNumber} recorded successfully.`,
    data: created,
  });
});

export const listPayments = asyncHandler(async (req, res) => {
  const { direction, company, supplier, mode, status = 'active', search, fromDate, toDate } = req.query;
  const query = {};
  if (status !== 'all') query.status = status;
  if (direction) query.direction = direction;
  if (company) query.company = company;
  if (supplier) query.supplier = supplier;
  if (mode) query.mode = mode;
  const dateRange = parseDateRange(fromDate, toDate);
  if (dateRange) query.date = dateRange;
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    query.$or = [{ paymentNumber: rx }, { referenceNumber: rx }, { remarks: rx }];
  }

  const { page, limit, skip } = parsePagination(req.query, 25);
  const [items, total, summaryAgg] = await Promise.all([
    Payment.find(query)
      .populate('company', 'companyName')
      .populate('supplier', 'supplierName')
      .sort({ date: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Payment.countDocuments(query),
    Payment.aggregate([
      { $match: query },
      {
        $group: {
          _id: '$direction',
          total: { $sum: '$amount' },
          count: { $sum: 1 },
        },
      },
    ]),
  ]);

  const received = summaryAgg.find((s) => s._id === 'receive')?.total || 0;
  const made = summaryAgg.find((s) => s._id === 'make')?.total || 0;

  res.json({
    success: true,
    data: items,
    summary: { totalReceived: received, totalMade: made },
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
});

export const getPendingDocuments = asyncHandler(async (req, res) => {
  const { partyType, partyId } = req.query;
  if (!partyType || !partyId) {
    throw new ApiError(400, 'partyType and partyId are required.');
  }

  if (partyType === 'company') {
    const [invoices, unbilledChallans] = await Promise.all([
      SalesInvoice.find({
        company: partyId,
        status: 'active',
        paymentStatus: { $in: ['unpaid', 'partial', 'overdue'] },
      })
        .sort({ invoiceDate: 1 })
        .lean(),
      SalesChallan.find({
        company: partyId,
        status: 'active',
        billingStatus: 'unbilled',
        paymentStatus: { $in: ['unpaid', 'partial', 'overdue'] },
      })
        .sort({ date: 1 })
        .lean(),
    ]);
    return res.json({ success: true, data: { invoices, challans: unbilledChallans } });
  }

  const purchases = await PurchaseChallan.find({
    supplier: partyId,
    status: 'active',
    paymentStatus: { $in: ['unpaid', 'partial', 'overdue'] },
  })
    .sort({ date: 1 })
    .lean();

  res.json({ success: true, data: { purchases } });
});

export const getOutstandingSummary = asyncHandler(async (req, res) => {
  const type = req.params.type === 'payables' ? 'payables' : 'receivables';
  const now = new Date();

  if (type === 'receivables') {
    const companies = await Company.find({ isActive: true }).lean();
    const [salesAgg, payAgg, invList] = await Promise.all([
      SalesChallan.aggregate([
        { $match: { status: 'active' } },
        { $group: { _id: '$company', totalSales: { $sum: '$finalAmount' }, count: { $sum: 1 } } },
      ]),
      Payment.aggregate([
        { $match: { status: 'active', direction: 'receive' } },
        { $group: { _id: '$company', totalReceived: { $sum: '$amount' } } },
      ]),
      SalesInvoice.find({
        status: 'active',
        paymentStatus: { $in: ['unpaid', 'partial', 'overdue'] },
      })
        .populate('company', 'companyName')
        .sort({ dueDate: 1 })
        .lean(),
    ]);

    const sMap = new Map(salesAgg.map((r) => [String(r._id), r]));
    const pMap = new Map(payAgg.map((r) => [String(r._id), r]));

    const rows = companies
      .map((c) => {
        const s = sMap.get(String(c._id)) || { totalSales: 0, count: 0 };
        const p = pMap.get(String(c._id)) || { totalReceived: 0 };
        const balance = new Decimal(c.openingBalance || 0)
          .plus(s.totalSales || 0)
          .minus(p.totalReceived || 0)
          .toDecimalPlaces(2)
          .toNumber();
        return {
          partyId: c._id,
          name: c.companyName,
          mobile: c.mobile,
          creditPeriod: c.creditPeriod,
          openingBalance: c.openingBalance || 0,
          totalAmount: Number((s.totalSales || 0).toFixed(2)),
          settledAmount: Number((p.totalReceived || 0).toFixed(2)),
          outstanding: balance,
          challanCount: s.count || 0,
        };
      })
      .filter((r) => Math.abs(r.outstanding) > 0.01)
      .sort((a, b) => b.outstanding - a.outstanding);

    const overdueInvoices = invList
      .filter((inv) => inv.dueDate && new Date(inv.dueDate) < now)
      .map((inv) => ({ ...inv, isOverdue: true }));

    return res.json({
      success: true,
      data: {
        totalOutstanding: rows.reduce((s, r) => s + Math.max(0, r.outstanding), 0),
        overdueCount: overdueInvoices.length,
        rows,
        pendingDocuments: invList.map((inv) => ({
          ...inv,
          isOverdue: Boolean(inv.dueDate && new Date(inv.dueDate) < now),
        })),
      },
    });
  }

  // Payables
  const suppliers = await Supplier.find({ isActive: true }).lean();
  const [purchAgg, payAgg, pendingPurchases] = await Promise.all([
    PurchaseChallan.aggregate([
      { $match: { status: 'active' } },
      { $group: { _id: '$supplier', totalPurchases: { $sum: '$finalAmount' }, count: { $sum: 1 } } },
    ]),
    Payment.aggregate([
      { $match: { status: 'active', direction: 'make' } },
      { $group: { _id: '$supplier', totalPaid: { $sum: '$amount' } } },
    ]),
    PurchaseChallan.find({
      status: 'active',
      paymentStatus: { $in: ['unpaid', 'partial', 'overdue'] },
    })
      .populate('supplier', 'supplierName')
      .sort({ dueDate: 1 })
      .lean(),
  ]);

  const purMap = new Map(purchAgg.map((r) => [String(r._id), r]));
  const pMap = new Map(payAgg.map((r) => [String(r._id), r]));

  const rows = suppliers
    .map((sup) => {
      const p = purMap.get(String(sup._id)) || { totalPurchases: 0, count: 0 };
      const pay = pMap.get(String(sup._id)) || { totalPaid: 0 };
      const balance = new Decimal(sup.openingBalance || 0)
        .plus(p.totalPurchases || 0)
        .minus(pay.totalPaid || 0)
        .toDecimalPlaces(2)
        .toNumber();
      return {
        partyId: sup._id,
        name: sup.supplierName,
        mobile: sup.mobile,
        creditPeriod: sup.creditPeriod,
        openingBalance: sup.openingBalance || 0,
        totalAmount: Number((p.totalPurchases || 0).toFixed(2)),
        settledAmount: Number((pay.totalPaid || 0).toFixed(2)),
        outstanding: balance,
        challanCount: p.count || 0,
      };
    })
    .filter((r) => Math.abs(r.outstanding) > 0.01)
    .sort((a, b) => b.outstanding - a.outstanding);

  const overdueCount = pendingPurchases.filter((pc) => pc.dueDate && new Date(pc.dueDate) < now).length;

  res.json({
    success: true,
    data: {
      totalOutstanding: rows.reduce((s, r) => s + Math.max(0, r.outstanding), 0),
      overdueCount,
      rows,
      pendingDocuments: pendingPurchases.map((pc) => ({
        ...pc,
        isOverdue: Boolean(pc.dueDate && new Date(pc.dueDate) < now),
      })),
    },
  });
});

export const cancelPayment = asyncHandler(async (req, res) => {
  const { reason = 'Reversed by user' } = req.body || {};
  const payment = await Payment.findById(req.params.id);
  if (!payment) throw new ApiError(404, 'Payment not found.');
  if (payment.status === 'cancelled') throw new ApiError(400, 'Payment is already cancelled.');

  await withOptionalTransaction(async (session) => {
    const allocs = await PaymentAllocation.find({ payment: payment._id, status: 'active' }).session(session || null);
    for (const a of allocs) {
      a.status = 'reversed';
      await a.save({ session: session || undefined });
      const targetId =
        a.targetType === 'sales_invoice'
          ? a.salesInvoice
          : a.targetType === 'sales_challan'
            ? a.salesChallan
            : a.purchaseChallan;
      if (targetId) {
        await recalculateTargetBalance(a.targetType, targetId, session);
      }
    }
    payment.status = 'cancelled';
    payment.cancellationReason = reason;
    payment.allocatedAmount = 0;
    payment.unallocatedAmount = 0;
    await payment.save({ session: session || undefined });
  });

  await logAudit({
    req,
    action: 'cancel',
    entityType: 'Payment',
    entityId: payment._id,
    entityRef: payment.paymentNumber,
    summary: `Reversed payment ${payment.paymentNumber}. Reason: ${reason}`,
  });

  res.json({ success: true, message: `Payment ${payment.paymentNumber} reversed safely.` });
});
