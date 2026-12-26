import mongoose from 'mongoose';

const salesChallanSchema = new mongoose.Schema(
  {
    challanNumber: { type: String, required: true, unique: true, trim: true },
    date: { type: Date, required: true, index: true },
    company: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', default: null, index: true },
    projectNameManual: { type: String, trim: true, default: '', maxlength: 160 },
    vehicleNumber: { type: String, required: true, trim: true, uppercase: true, maxlength: 40, index: true },
    taxType: { type: String, enum: ['CGST_SGST', 'IGST'], default: 'CGST_SGST' },

    // Aggregated Sales Totals
    grossAmount: { type: Number, default: 0 },
    discountAmount: { type: Number, default: 0 },
    taxableAmount: { type: Number, default: 0 },
    gstAmount: { type: Number, default: 0 },
    cgstAmount: { type: Number, default: 0 },
    sgstAmount: { type: Number, default: 0 },
    igstAmount: { type: Number, default: 0 },
    transportCharges: { type: Number, default: 0 },
    otherCharges: { type: Number, default: 0 },
    finalAmount: { type: Number, default: 0 },

    // Aggregated Purchase & Profitability Totals
    totalPurchaseTaxable: { type: Number, default: 0 },
    totalPurchaseAmount: { type: Number, default: 0 },
    grossMargin: { type: Number, default: 0 },
    netContribution: { type: Number, default: 0 },

    // Item summary for fast register display
    itemCount: { type: Number, default: 0 },
    totalQuantity: { type: Number, default: 0 },
    suppliers: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Supplier' }],
    materials: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Material' }],
    linkedPurchaseChallans: [{ type: mongoose.Schema.Types.ObjectId, ref: 'PurchaseChallan' }],

    // Billing state
    billingStatus: { type: String, enum: ['unbilled', 'billed'], default: 'unbilled', index: true },
    invoice: { type: mongoose.Schema.Types.ObjectId, ref: 'SalesInvoice', default: null },
    invoiceNumber: { type: String, default: '' },

    // Payment state
    paidAmount: { type: Number, default: 0 },
    outstandingAmount: { type: Number, default: 0 },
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

salesChallanSchema.index({ company: 1, date: -1 });
salesChallanSchema.index({ billingStatus: 1, company: 1, date: 1 });
salesChallanSchema.index({ status: 1, date: -1 });
salesChallanSchema.index({ status: 1, paymentStatus: 1, company: 1 });

export const SalesChallan = mongoose.models.SalesChallan || mongoose.model('SalesChallan', salesChallanSchema);
