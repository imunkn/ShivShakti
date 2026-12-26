import mongoose from 'mongoose';

const groupedItemSchema = new mongoose.Schema(
  {
    material: { type: mongoose.Schema.Types.ObjectId, ref: 'Material' },
    materialName: { type: String, required: true },
    hsnCode: { type: String, default: '' },
    unit: { type: String, default: 'Ton' },
    quantity: { type: Number, default: 0 },
    rate: { type: Number, default: 0 },
    gstRate: { type: Number, default: 0 },
    gstMode: { type: String, default: 'exclusive' },
    discountAmount: { type: Number, default: 0 },
    taxableAmount: { type: Number, default: 0 },
    cgstAmount: { type: Number, default: 0 },
    sgstAmount: { type: Number, default: 0 },
    igstAmount: { type: Number, default: 0 },
    gstAmount: { type: Number, default: 0 },
    transportCharges: { type: Number, default: 0 },
    otherCharges: { type: Number, default: 0 },
    totalAmount: { type: Number, default: 0 },
    challanNumbers: [{ type: String }],
  },
  { _id: false }
);

const challanRefSchema = new mongoose.Schema(
  {
    challan: { type: mongoose.Schema.Types.ObjectId, ref: 'SalesChallan' },
    challanNumber: { type: String },
    date: { type: Date },
    vehicleNumber: { type: String },
    projectName: { type: String, default: '' },
    amount: { type: Number, default: 0 },
  },
  { _id: false }
);

const salesInvoiceSchema = new mongoose.Schema(
  {
    invoiceNumber: { type: String, required: true, unique: true, trim: true },
    invoiceDate: { type: Date, required: true, index: true },
    periodFrom: { type: Date, required: true },
    periodTo: { type: Date, required: true },
    dueDate: { type: Date, required: true, index: true },
    company: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', default: null },
    projectNameSnapshot: { type: String, default: '' },
    companySnapshot: {
      companyName: String,
      gstin: String,
      billingAddress: String,
      state: String,
      mobile: String,
      email: String,
    },
    taxType: { type: String, enum: ['CGST_SGST', 'IGST'], default: 'CGST_SGST' },
    challans: [{ type: mongoose.Schema.Types.ObjectId, ref: 'SalesChallan' }],
    challanRefs: [challanRefSchema],
    groupedItems: [groupedItemSchema],

    grossAmount: { type: Number, default: 0 },
    discountAmount: { type: Number, default: 0 },
    taxableAmount: { type: Number, default: 0 },
    gstAmount: { type: Number, default: 0 },
    cgstAmount: { type: Number, default: 0 },
    sgstAmount: { type: Number, default: 0 },
    igstAmount: { type: Number, default: 0 },
    transportCharges: { type: Number, default: 0 },
    otherCharges: { type: Number, default: 0 },
    roundOffAmount: { type: Number, default: 0 },
    finalAmount: { type: Number, default: 0 },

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
    remarks: { type: String, default: '', maxlength: 1000 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

salesInvoiceSchema.index({ company: 1, invoiceDate: -1 });
salesInvoiceSchema.index({ status: 1, paymentStatus: 1 });
salesInvoiceSchema.index({ company: 1, status: 1, paymentStatus: 1 });

export const SalesInvoice =
  mongoose.models.SalesInvoice || mongoose.model('SalesInvoice', salesInvoiceSchema);
