import mongoose from 'mongoose';

const supplierSchema = new mongoose.Schema(
  {
    supplierName: { type: String, required: true, trim: true, maxlength: 160 },
    contactPerson: { type: String, trim: true, default: '', maxlength: 120 },
    mobile: { type: String, trim: true, default: '', maxlength: 30 },
    email: { type: String, trim: true, lowercase: true, default: '', maxlength: 160 },
    gstin: { type: String, trim: true, uppercase: true, default: '', maxlength: 20 },
    address: { type: String, trim: true, default: '', maxlength: 500 },
    state: { type: String, trim: true, default: 'Gujarat', maxlength: 80 },
    paymentTerms: { type: String, trim: true, default: 'Credit', maxlength: 100 },
    creditPeriod: { type: Number, default: 30, min: 0, max: 365 },
    openingBalance: { type: Number, default: 0 },
    remarks: { type: String, trim: true, default: '', maxlength: 500 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

supplierSchema.index({ supplierName: 1 });
supplierSchema.index({ gstin: 1 });
supplierSchema.index({ isActive: 1 });

export const Supplier = mongoose.models.Supplier || mongoose.model('Supplier', supplierSchema);
