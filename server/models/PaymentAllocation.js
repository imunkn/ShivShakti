import mongoose from 'mongoose';

const paymentAllocationSchema = new mongoose.Schema(
  {
    payment: { type: mongoose.Schema.Types.ObjectId, ref: 'Payment', required: true, index: true },
    direction: { type: String, enum: ['receive', 'make'], required: true },
    targetType: {
      type: String,
      enum: ['sales_invoice', 'sales_challan', 'purchase_challan'],
      required: true,
    },
    salesInvoice: { type: mongoose.Schema.Types.ObjectId, ref: 'SalesInvoice', default: null, index: true },
    salesChallan: { type: mongoose.Schema.Types.ObjectId, ref: 'SalesChallan', default: null, index: true },
    purchaseChallan: { type: mongoose.Schema.Types.ObjectId, ref: 'PurchaseChallan', default: null, index: true },
    amount: { type: Number, required: true, min: 0.01 },
    date: { type: Date, required: true },
    status: { type: String, enum: ['active', 'reversed'], default: 'active', index: true },
  },
  { timestamps: true }
);

export const PaymentAllocation =
  mongoose.models.PaymentAllocation || mongoose.model('PaymentAllocation', paymentAllocationSchema);
