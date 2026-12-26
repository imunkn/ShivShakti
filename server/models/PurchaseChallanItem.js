import mongoose from 'mongoose';

const purchaseChallanItemSchema = new mongoose.Schema(
  {
    purchaseChallan: { type: mongoose.Schema.Types.ObjectId, ref: 'PurchaseChallan', required: true, index: true },
    date: { type: Date, required: true, index: true },
    supplier: { type: mongoose.Schema.Types.ObjectId, ref: 'Supplier', required: true, index: true },
    material: { type: mongoose.Schema.Types.ObjectId, ref: 'Material', required: true, index: true },
    project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', default: null, index: true },
    projectNameManual: { type: String, default: '' },
    vehicleNumber: { type: String, uppercase: true, trim: true, default: '', index: true },

    quantity: { type: Number, required: true, min: 0.0001 },
    allocatedQuantity: { type: Number, default: 0, min: 0 },
    unit: { type: String, default: 'Ton' },
    purchaseRate: { type: Number, required: true, min: 0 },
    gstRate: { type: Number, default: 0, min: 0, max: 100 },
    gstMode: { type: String, enum: ['exclusive', 'inclusive'], default: 'exclusive' },
    discountType: { type: String, enum: ['none', 'fixed', 'percentage'], default: 'none' },
    discountValue: { type: Number, default: 0, min: 0 },
    taxType: { type: String, enum: ['CGST_SGST', 'IGST'], default: 'CGST_SGST' },
    freightCharges: { type: Number, default: 0, min: 0 },
    otherCharges: { type: Number, default: 0, min: 0 },

    grossAmount: { type: Number, default: 0 },
    discountAmount: { type: Number, default: 0 },
    taxableAmount: { type: Number, default: 0 },
    gstAmount: { type: Number, default: 0 },
    cgstAmount: { type: Number, default: 0 },
    sgstAmount: { type: Number, default: 0 },
    igstAmount: { type: Number, default: 0 },
    finalAmount: { type: Number, default: 0 },

    // Back-references for linked sales
    linkedSalesAllocations: [
      {
        salesChallan: { type: mongoose.Schema.Types.ObjectId, ref: 'SalesChallan' },
        salesItem: { type: mongoose.Schema.Types.ObjectId, ref: 'SalesChallanItem' },
        company: { type: mongoose.Schema.Types.ObjectId, ref: 'Company' },
        allocatedQty: { type: Number, default: 0 },
        allocatedAt: { type: Date, default: Date.now },
      },
    ],
    sourceType: { type: String, enum: ['independent', 'linked_sales'], default: 'independent' },
    status: { type: String, enum: ['active', 'cancelled'], default: 'active', index: true },
  },
  { timestamps: true }
);

purchaseChallanItemSchema.index({ supplier: 1, material: 1, date: -1 });
purchaseChallanItemSchema.index({ material: 1, status: 1 });

export const PurchaseChallanItem =
  mongoose.models.PurchaseChallanItem || mongoose.model('PurchaseChallanItem', purchaseChallanItemSchema);
