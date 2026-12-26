import {
  GstConfiguration,
  AuditLog,
  Company,
  Supplier,
  Material,
  Project,
  SalesChallan,
  SalesChallanItem,
  PurchaseChallan,
  PurchaseChallanItem,
  SalesInvoice,
  Payment,
  PaymentAllocation,
  Expense,
  Counter,
} from '../models/index.js';
import { ApiError, asyncHandler } from '../utils/apiError.js';
import { parsePagination, parseDateRange, escapeRegex } from '../utils/sanitize.js';
import { logAudit } from '../utils/audit.js';

export const getSettings = asyncHandler(async (_req, res) => {
  let config = await GstConfiguration.findOne({ singletonKey: 'default' }).lean();
  if (!config) {
    config = await GstConfiguration.create({ singletonKey: 'default' });
    config = config.toObject();
  }
  res.json({ success: true, data: config });
});

export const updateSettings = asyncHandler(async (req, res) => {
  const allowedFields = [
    'businessName',
    'tagline',
    'address',
    'city',
    'state',
    'pincode',
    'phone',
    'email',
    'gstin',
    'pan',
    'bankDetails',
    'defaultGstRate',
    'defaultGstMode',
    'defaultCreditDays',
    'financialYearStartMonth',
    'numbering',
    'invoiceSettings',
  ];

  const update = {};
  for (const field of allowedFields) {
    if (req.body[field] !== undefined) {
      update[field] = req.body[field];
    }
  }

  const config = await GstConfiguration.findOneAndUpdate(
    { singletonKey: 'default' },
    { $set: update },
    { new: true, upsert: true, runValidators: true }
  );

  await logAudit({
    req,
    action: 'settings',
    entityType: 'GstConfiguration',
    entityId: config._id,
    entityRef: 'default',
    summary: 'Updated business profile / GST / numbering settings',
  });

  res.json({ success: true, message: 'Settings saved successfully.', data: config });
});

export const listAuditLogs = asyncHandler(async (req, res) => {
  const { action, entityType, search, fromDate, toDate } = req.query;
  const query = {};
  if (action) query.action = action;
  if (entityType) query.entityType = entityType;
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    query.$or = [{ summary: rx }, { userName: rx }, { entityRef: rx }];
  }
  const dateFilter = parseDateRange(fromDate, toDate);
  if (dateFilter) query.createdAt = dateFilter;

  const { page, limit, skip } = parsePagination(req.query, 40, 200);
  const [items, total] = await Promise.all([
    AuditLog.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    AuditLog.countDocuments(query),
  ]);

  res.json({ success: true, data: items, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
});

export const exportBackup = asyncHandler(async (req, res) => {
  const [
    settings,
    companies,
    suppliers,
    materials,
    projects,
    salesChallans,
    salesChallanItems,
    purchaseChallans,
    purchaseChallanItems,
    salesInvoices,
    payments,
    paymentAllocations,
    expenses,
    counters,
  ] = await Promise.all([
    GstConfiguration.find().lean(),
    Company.find().lean(),
    Supplier.find().lean(),
    Material.find().lean(),
    Project.find().lean(),
    SalesChallan.find().lean(),
    SalesChallanItem.find().lean(),
    PurchaseChallan.find().lean(),
    PurchaseChallanItem.find().lean(),
    SalesInvoice.find().lean(),
    Payment.find().lean(),
    PaymentAllocation.find().lean(),
    Expense.find().lean(),
    Counter.find().lean(),
  ]);

  await logAudit({
    req,
    action: 'backup',
    entityType: 'System',
    summary: 'Exported full JSON database backup',
  });

  const payload = {
    meta: {
      app: 'SHIVSHAKTI ENTERPRISE',
      version: '1.0.0',
      exportedAt: new Date().toISOString(),
      exportedBy: req.user?.username || 'admin',
    },
    collections: {
      gstconfigurations: settings,
      companies,
      suppliers,
      materials,
      projects,
      saleschallans: salesChallans,
      saleschallanitems: salesChallanItems,
      purchasechallans: purchaseChallans,
      purchasechallanitems: purchaseChallanItems,
      salesinvoices: salesInvoices,
      payments,
      paymentallocations: paymentAllocations,
      expenses,
      counters,
    },
  };

  const fname = `shivshakti_backup_${new Date().toISOString().slice(0, 10)}.json`;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', `attachment; filename="${fname}"`);
  res.status(200).send(JSON.stringify(payload, null, 2));
});

export const restoreBackup = asyncHandler(async (req, res) => {
  const { collections, mode = 'merge' } = req.body || {};
  if (!collections || typeof collections !== 'object') {
    throw new ApiError(400, 'Invalid backup file format: missing collections object.');
  }

  const map = {
    gstconfigurations: GstConfiguration,
    companies: Company,
    suppliers: Supplier,
    materials: Material,
    projects: Project,
    saleschallans: SalesChallan,
    saleschallanitems: SalesChallanItem,
    purchasechallans: PurchaseChallan,
    purchasechallanitems: PurchaseChallanItem,
    salesinvoices: SalesInvoice,
    payments: Payment,
    paymentallocations: PaymentAllocation,
    expenses: Expense,
    counters: Counter,
  };

  const summary = {};
  for (const [key, Model] of Object.entries(map)) {
    const docs = collections[key];
    if (!Array.isArray(docs)) continue;

    if (mode === 'replace') {
      await Model.deleteMany({});
      if (docs.length > 0) {
        await Model.insertMany(docs, { ordered: false });
      }
      summary[key] = docs.length;
    } else {
      let upserted = 0;
      for (const doc of docs) {
        if (!doc || !doc._id) continue;
        await Model.updateOne({ _id: doc._id }, { $set: doc }, { upsert: true });
        upserted += 1;
      }
      summary[key] = upserted;
    }
  }

  await logAudit({
    req,
    action: 'restore',
    entityType: 'System',
    summary: `Restored backup (${mode} mode)`,
    metadata: summary,
  });

  res.json({ success: true, message: 'Backup restored successfully.', data: summary });
});
