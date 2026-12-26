import { z } from 'zod';
import { Expense } from '../models/index.js';
import { ApiError, asyncHandler } from '../utils/apiError.js';
import { getNextSequenceNumber } from '../services/counterService.js';
import { parseDateRange, parsePagination } from '../utils/sanitize.js';
import { logAudit } from '../utils/audit.js';

export const createExpenseSchema = z.object({
  date: z.string().min(1),
  category: z.enum(['Freight', 'Loading/Unloading', 'Diesel', 'Driver Allowance', 'Maintenance', 'Office', 'Other']).default('Freight'),
  amount: z.coerce.number().min(0),
  gstAmount: z.coerce.number().min(0).optional().default(0),
  project: z.string().optional().nullable().default(null),
  salesChallan: z.string().optional().nullable().default(null),
  purchaseChallan: z.string().optional().nullable().default(null),
  vehicleNumber: z.string().max(40).optional().default(''),
  mode: z.enum(['cash', 'upi', 'bank_transfer', 'cheque', 'other']).optional().default('cash'),
  referenceNumber: z.string().max(100).optional().default(''),
  description: z.string().max(500).optional().default(''),
});

export const listExpenses = asyncHandler(async (req, res) => {
  const { category, fromDate, toDate } = req.query;
  const query = { status: 'active' };
  if (category) query.category = category;
  const dr = parseDateRange(fromDate, toDate);
  if (dr) query.date = dr;

  const { page, limit, skip } = parsePagination(req.query, 25);
  const [items, total] = await Promise.all([
    Expense.find(query).populate('project', 'projectName').sort({ date: -1 }).skip(skip).limit(limit).lean(),
    Expense.countDocuments(query),
  ]);
  res.json({ success: true, data: items, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
});

export const createExpense = asyncHandler(async (req, res) => {
  const expDate = new Date(req.body.date);
  const expenseNumber = await getNextSequenceNumber('expense', expDate);
  const totalAmount = Number((Number(req.body.amount) + Number(req.body.gstAmount || 0)).toFixed(2));
  const expense = await Expense.create({
    ...req.body,
    expenseNumber,
    date: expDate,
    totalAmount,
    vehicleNumber: (req.body.vehicleNumber || '').toUpperCase(),
    createdBy: req.user?._id || null,
  });
  await logAudit({ req, action: 'create', entityType: 'Expense', entityId: expense._id, entityRef: expenseNumber, summary: `Recorded expense ${expenseNumber} (Rs.${totalAmount})` });
  res.status(201).json({ success: true, data: expense });
});

export const cancelExpense = asyncHandler(async (req, res) => {
  const exp = await Expense.findByIdAndUpdate(req.params.id, { status: 'cancelled' }, { new: true });
  if (!exp) throw new ApiError(404, 'Expense not found.');
  await logAudit({ req, action: 'cancel', entityType: 'Expense', entityId: exp._id, entityRef: exp.expenseNumber, summary: `Cancelled expense ${exp.expenseNumber}` });
  res.json({ success: true, message: 'Expense cancelled.' });
});
