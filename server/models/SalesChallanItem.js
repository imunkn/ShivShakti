import mongoose from 'mongoose';

const salesChallanItemSchema = new mongoose.Schema(
  {
    salesChallan: { type: mongoose.Schema.Types.ObjectId, ref: 'SalesChallan', required: true, index: true },
    date: { type: Date, required: true, index: true },
    company: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', default: null, index: true },
    projectNameManual: { type: String, default: '' },
    vehicleNumber: { type: String, required: true, uppercase: true, trim: true, index: true },

    supplier: { type: mongoose.Schema.Types.ObjectId, ref: 'Supplier', default: null, index: true },
    material: { type: mongoose.Schema.Types.ObjectId, ref: 'Material', required: true, index: true },

    // Purchase side (stored historically)
    purchaseQuantity: { type: Number, default: 0, min: 0 },
    purchaseUnit: { type: String, default: 'Ton' },
    purchaseRate: { type: Number, default: 0, min: 0 },
    purchaseGstRate: { type: Number, default: 0, min: 0, max: 100 },
    purchaseGstMode: { type: String, enum: ['exclusive', 'inclusive'], default: 'exclusive' },
    purchaseDiscountType: { type: String, enum: ['none', 'fixed', 'percentage'], default: 'none' },
    purchaseDiscountValue: { type: Number, default: 0, min: 0 },
    purchaseTaxType: { type: String, enum: ['CGST_SGST', 'IGST'], default: 'CGST_SGST' },
    purchaseGrossAmount: { type: Number, default: 0 },
    purchaseDiscountAmount: { type: Number, default: 0 },
    purchaseTaxableAmount: { type: Number, default: 0 },
    purchaseGstAmount: { type: Number, default: 0 },
    purchaseCgstAmount: { type: Number, default: 0 },
    purchaseSgstAmount: { type: Number, default: 0 },
    purchaseIgstAmount: { type: Number, default: 0 },
    purchaseTotal: { type: Number, default: 0 },

    // Sales side (stored historically)
    salesQuantity: { type: Number, required: true, min: 0.0001 },
    salesUnit: { type: String, default: 'Ton' },
    sellingRate: { type: Number, required: true, min: 0 },
    salesGstRate: { type: Number, default: 0, min: 0, max: 100 },
    salesGstMode: { type: String, enum: ['exclusive', 'inclusive'], default: 'exclusive' },
    salesDiscountType: { type: String, enum: ['none', 'fixed', 'percentage'], default: 'none' },
    salesDiscountValue: { type: Number, default: 0, min: 0 },
    salesTaxType: { type: String, enum: ['CGST_SGST', 'IGST'], default: 'CGST_SGST' },
    transportCharges: { type: Number, default: 0, min: 0 },
    otherCharges: { type: Number, default: 0, min: 0 },
    salesGrossAmount: { type: Number, default: 0 },
    salesDiscountAmount: { type: Number, default: 0 },
    salesTaxableAmount: { type: Number, default: 0 },
    salesGstAmount: { type: Number, default: 0 },
    salesCgstAmount: { type: Number, default: 0 },
    salesSgstAmount: { type: Number, default: 0 },
    salesIgstAmount: { type: Number, default: 0 },
    salesTotal: { type: Number, default: 0 },

    // Profitability
    grossMargin: { type: Number, default: 0 },
    netContribution: { type: Number, default: 0 },
    marginPercent: { type: Number, default: 0 },
    costingMethod: { type: String, enum: ['actual_linked', 'weighted_average', 'estimated'], default: 'actual_linked' },

    // Linked purchase references
    purchaseLinkMode: { type: String, enum: ['new', 'existing', 'none'], default: 'new' },
    linkedPurchaseChallan: { type: mongoose.Schema.Types.ObjectId, ref: 'PurchaseChallan', default: null },
    linkedPurchaseItem: { type: mongoose.Schema.Types.ObjectId, ref: 'PurchaseChallanItem', default: null },

    status: { type: String, enum: ['active', 'cancelled'], default: 'active', index: true },
  },
  { timestamps: true }
);

salesChallanItemSchema.index({ supplier: 1, material: 1, date: -1 });
salesChallanItemSchema.index({ material: 1, date: -1 });

export const SalesChallanItem =
  mongoose.models.SalesChallanItem || mongoose.model('SalesChallanItem', salesChallanItemSchema);
