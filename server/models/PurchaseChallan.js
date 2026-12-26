import mongoose from 'mongoose';

const purchaseChallanSchema = new mongoose.Schema(
  {
    challanNumber: { type: String, required: true, unique: true, trim: true },
    supplierChallanRef: { type: String, trim: true, default: '', maxlength: 80 },
    date: { type: Date, required: true, index: true },
    supplier: { type: mongoose.Schema.Types.ObjectId, ref: 'Supplier', required: true, index: true },
    project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', default: null, index: true },
    projectNameManual: { type: String, trim: true, default: '', maxlength: 160 },
    vehicleNumber: { type: String, trim: true, uppercase: true, default: '', maxlength: 40, index: true },
    taxType: { type: String, enum: ['CGST_SGST', 'IGST'], default: 'CGST_SGST' },

    sourceType: {
      type: String,
      enum: ['independent', 'linked_sales'],
      default: 'independent',
      index: true,
    },
    linkedSalesChallans: [{ type: mongoose.Schema.Types.ObjectId, ref: 'SalesChallan' }],
    linkedCompanies: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Company' }],

    // Financial totals
    grossAmount: { type: Number, default: 0 },
    discountAmount: { type: Number, default: 0 },
    taxableAmount: { type: Number, default: 0 },
    gstAmount: { type: Number, default: 0 },
    cgstAmount: { type: Number, default: 0 },
    sgstAmount: { type: Number, default: 0 },
    igstAmount: { type: Number, default: 0 },
    freightCharges: { type: Number, default: 0 },
    otherCharges: { type: Number, default: 0 },
    finalAmount: { type: Number, default: 0 },

    itemCount: { type: Number, default: 0 },
    totalQuantity: { type: Number, default: 0 },
    materials: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Material' }],

    // Payment state
    paidAmount: { type: Number, default: 0 },
    outstandingAmount: { type: Number, default: 0 },
    dueDate: { type: Date, default: null },
    paymentStatus: {
      type: String,
      enum: ['unpaid', 'partial', 'paid', 'overdue'],
      default: 'unpaid',
      index: true,
    },

    status: { type: String, enum: ['active', 'cancelled'], default: 'active', index: true },
    cancellationReason: { type: String, default: '' },
    cancelledAt: { type: Date, default: null },
    remarks: { type: String, trim: true, default: '', maxlength: 1000 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

purchaseChallanSchema.index({ supplier: 1, date: -1 });
purchaseChallanSchema.index({ status: 1, date: -1 });
purchaseChallanSchema.index({ supplier: 1, status: 1, paymentStatus: 1 });

export const PurchaseChallan =
  mongoose.models.PurchaseChallan || mongoose.model('PurchaseChallan', purchaseChallanSchema);
