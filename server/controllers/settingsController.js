import { z } from 'zod';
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
import { parsePagination, parseDateRange, escapeRegex, sanitizeValue } from '../utils/sanitize.js';
import { logAudit } from '../utils/audit.js';
import { parseMultipartFile, validateLogoBuffer, generateSafeLogoFilename } from '../utils/logoValidator.js';

export const updateSettingsSchema = z.object({
  businessName: z.string().min(1).max(160).trim().optional(),
  tagline: z.string().max(200).trim().optional(),
  address: z.string().max(500).trim().optional(),
  city: z.string().max(100).trim().optional(),
  state: z.string().max(80).trim().optional(),
  pincode: z.string().max(20).trim().optional(),
  phone: z.string().max(30).trim().optional(),
  email: z.string().email().or(z.literal('')).optional(),
  gstin: z.string().max(20).trim().optional(),
  pan: z.string().max(20).trim().optional(),
  bankDetails: z
    .object({
      bankName: z.string().max(120).optional(),
      accountName: z.string().max(160).optional(),
      accountNumber: z.string().max(40).optional(),
      ifscCode: z.string().max(20).optional(),
      branch: z.string().max(120).optional(),
    })
    .optional(),
  defaultGstRate: z.coerce.number().min(0).max(100).optional(),
  defaultGstMode: z.enum(['exclusive', 'inclusive']).optional(),
  defaultCreditDays: z.coerce.number().min(0).max(365).optional(),
  financialYearStartMonth: z.coerce.number().int().min(1).max(12).optional(),
  numbering: z
    .object({
      salesChallanPrefix: z.string().min(1).max(12).optional(),
      purchaseChallanPrefix: z.string().min(1).max(12).optional(),
      invoicePrefix: z.string().min(1).max(12).optional(),
      receiptPrefix: z.string().min(1).max(12).optional(),
      paymentPrefix: z.string().min(1).max(12).optional(),
    })
    .optional(),
  invoiceSettings: z
    .object({
      roundOffInvoice: z.boolean().optional(),
      showBankDetails: z.boolean().optional(),
      showChallanSummary: z.boolean().optional(),
      termsAndConditions: z.string().max(2000).optional(),
      footerNote: z.string().max(300).optional(),
    })
    .optional(),
});

export const restoreBackupSchema = z.object({
  collections: z.record(z.array(z.record(z.any())).max(50000)),
  mode: z.enum(['merge']).optional().default('merge'),
});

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

async function deleteObsoleteBlobIfAny(logo) {
  if (logo?.storageType === 'vercel_blob' && logo?.url && process.env.BLOB_READ_WRITE_TOKEN) {
    try {
      await fetch('https://blob.vercel-storage.com/delete', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.BLOB_READ_WRITE_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ urls: [logo.url] }),
      });
    } catch {
      // ignore cleanup failure
    }
  }
}

export const uploadLogo = asyncHandler(async (req, res) => {
  const contentType = req.headers['content-type'] || '';
  let rawFileBuffer;
  if (contentType.includes('multipart/form-data') && Buffer.isBuffer(req.body)) {
    const parsed = parseMultipartFile(req.body, contentType, 'logo');
    rawFileBuffer = parsed.buffer;
  } else if (Buffer.isBuffer(req.body)) {
    rawFileBuffer = req.body;
  } else {
    throw new ApiError(400, 'Please upload a valid image file using multipart/form-data.');
  }

  let validated;
  try {
    validated = validateLogoBuffer(rawFileBuffer);
  } catch (err) {
    throw new ApiError(400, err.message);
  }

  const fileName = generateSafeLogoFilename(validated.ext);
  const existing = await GstConfiguration.findOne({ singletonKey: 'default' }).lean();
  const now = new Date();
  const versionStamp = now.getTime();

  let logoMeta;
  let logoBinaryToStore = null;

  // Use Vercel Blob persistent object storage if BLOB_READ_WRITE_TOKEN is configured
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    const uploadRes = await fetch(`https://blob.vercel-storage.com/logos/${fileName}`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${process.env.BLOB_READ_WRITE_TOKEN}`,
        'Content-Type': validated.mimeType,
        'x-content-type': validated.mimeType,
      },
      body: validated.buffer,
    });
    if (!uploadRes.ok) {
      throw new ApiError(502, 'Failed to store logo in Vercel Blob storage.');
    }
    const blobJson = await uploadRes.json();
    logoMeta = {
      url: blobJson.url,
      storageType: 'vercel_blob',
      fileName,
      mimeType: validated.mimeType,
      size: validated.buffer.length,
      updatedAt: now,
    };
  } else {
    logoMeta = {
      url: `/api/settings/logo?v=${versionStamp}`,
      storageType: 'database',
      fileName,
      mimeType: validated.mimeType,
      size: validated.buffer.length,
      updatedAt: now,
    };
    logoBinaryToStore = validated.buffer;
  }

  const updated = await GstConfiguration.findOneAndUpdate(
    { singletonKey: 'default' },
    { $set: { logo: logoMeta, logoBinary: logoBinaryToStore } },
    { new: true, upsert: true }
  ).lean();

  await deleteObsoleteBlobIfAny(existing?.logo);

  await logAudit({
    req,
    action: 'settings',
    entityType: 'GstConfiguration',
    entityId: updated._id,
    entityRef: fileName,
    summary: `Updated company logo (${validated.mimeType}, ${(validated.buffer.length / 1024).toFixed(1)} KB)`,
  });

  res.json({
    success: true,
    message: 'Company logo uploaded successfully.',
    data: { logo: updated.logo },
  });
});

export const getLogo = asyncHandler(async (req, res) => {
  const config = await GstConfiguration.findOne({ singletonKey: 'default' }).select('+logoBinary').lean();
  if (!config?.logo || config.logo.storageType === 'none') {
    return res.status(404).json({ success: false, message: 'No custom logo configured.' });
  }
  if (config.logo.storageType === 'vercel_blob' && config.logo.url) {
    return res.redirect(302, config.logo.url);
  }
  if (!config.logoBinary) {
    return res.status(404).json({ success: false, message: 'Logo image not found.' });
  }
  const buf = Buffer.isBuffer(config.logoBinary)
    ? config.logoBinary
    : Buffer.from(config.logoBinary.buffer || config.logoBinary);

  res.setHeader('Content-Type', config.logo.mimeType || 'image/png');
  res.setHeader('Content-Length', buf.length);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.status(200).send(buf);
});

export const removeLogo = asyncHandler(async (req, res) => {
  const existing = await GstConfiguration.findOne({ singletonKey: 'default' }).lean();
  await deleteObsoleteBlobIfAny(existing?.logo);

  const updated = await GstConfiguration.findOneAndUpdate(
    { singletonKey: 'default' },
    {
      $set: {
        logo: { url: '', storageType: 'none', fileName: '', mimeType: '', size: 0, updatedAt: new Date() },
        logoBinary: null,
      },
    },
    { new: true }
  ).lean();

  await logAudit({
    req,
    action: 'settings',
    entityType: 'GstConfiguration',
    entityId: updated?._id,
    summary: 'Removed custom company logo',
  });

  res.json({
    success: true,
    message: 'Company logo removed.',
    data: { logo: updated?.logo || { url: '', storageType: 'none' } },
  });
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

    let upserted = 0;
    for (const doc of docs) {
      if (!doc || !doc._id) continue;
      const cleanDoc = sanitizeValue(doc);
      await Model.updateOne({ _id: cleanDoc._id }, { $set: cleanDoc }, { upsert: true });
      upserted += 1;
    }
    summary[key] = upserted;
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
