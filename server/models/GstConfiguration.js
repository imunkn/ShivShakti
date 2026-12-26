import mongoose from 'mongoose';

const gstConfigurationSchema = new mongoose.Schema(
  {
    singletonKey: { type: String, default: 'default', unique: true },
    businessName: { type: String, default: 'SHIVSHAKTI ENTERPRISE', trim: true },
    tagline: { type: String, default: 'Construction Material Trading & Supply', trim: true },
    address: { type: String, default: '', trim: true },
    city: { type: String, default: 'Ahmedabad', trim: true },
    state: { type: String, default: 'Gujarat', trim: true },
    pincode: { type: String, default: '', trim: true },
    phone: { type: String, default: '', trim: true },
    email: { type: String, default: '', trim: true },
    gstin: { type: String, default: '', uppercase: true, trim: true },
    pan: { type: String, default: '', uppercase: true, trim: true },
    logo: {
      url: { type: String, default: '' },
      storageType: { type: String, enum: ['none', 'database', 'vercel_blob'], default: 'none' },
      fileName: { type: String, default: '' },
      mimeType: { type: String, default: '' },
      size: { type: Number, default: 0 },
      updatedAt: { type: Date, default: null },
    },
    logoBinary: { type: Buffer, select: false, default: null },
    bankDetails: {
      bankName: { type: String, default: '' },
      accountName: { type: String, default: 'SHIVSHAKTI ENTERPRISE' },
      accountNumber: { type: String, default: '' },
      ifscCode: { type: String, default: '' },
      branch: { type: String, default: '' },
    },
    defaultGstRate: { type: Number, default: 5, min: 0, max: 100 },
    defaultGstMode: { type: String, enum: ['exclusive', 'inclusive'], default: 'exclusive' },
    defaultCreditDays: { type: Number, default: 30, min: 0, max: 365 },
    financialYearStartMonth: { type: Number, default: 4, min: 1, max: 12 },
    numbering: {
      salesChallanPrefix: { type: String, default: 'SC', trim: true },
      purchaseChallanPrefix: { type: String, default: 'PC', trim: true },
      invoicePrefix: { type: String, default: 'INV', trim: true },
      receiptPrefix: { type: String, default: 'RCP', trim: true },
      paymentPrefix: { type: String, default: 'PAY', trim: true },
    },
    invoiceSettings: {
      roundOffInvoice: { type: Boolean, default: true },
      showBankDetails: { type: Boolean, default: true },
      showChallanSummary: { type: Boolean, default: true },
      termsAndConditions: {
        type: String,
        default:
          '1. Goods once supplied will not be taken back.\n2. Payment due as per agreed credit terms.\n3. Subject to local jurisdiction.',
      },
      footerNote: { type: String, default: 'For SHIVSHAKTI ENTERPRISE — Authorized Signatory' },
    },
  },
  { timestamps: true }
);

export const GstConfiguration =
  mongoose.models.GstConfiguration || mongoose.model('GstConfiguration', gstConfigurationSchema);
