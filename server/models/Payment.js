import mongoose from 'mongoose';

const paymentSchema = new mongoose.Schema(
  {
    paymentNumber: { type: String, required: true, unique: true, trim: true },
    direction: { type: String, enum: ['receive', 'make'], required: true, index: true },
    partyType: { type: String, enum: ['company', 'supplier'], required: true },
    company: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', default: null, index: true },
    supplier: { type: mongoose.Schema.Types.ObjectId, ref: 'Supplier', default: null, index: true },
    date: { type: Date, required: true, index: true },
    amount: { type: Number, required: true, min: 0.01 },
    allocatedAmount: { type: Number, default: 0, min: 0 },
    unallocatedAmount: { type: Number, default: 0, min: 0 },
    mode: {
      type: String,
      enum: ['cash', 'upi', 'bank_transfer', 'cheque', 'other'],
      default: 'bank_transfer',
    },
    referenceNumber: { type: String, trim: true, default: '', maxlength: 100 },
    isAdvance: { type: Boolean, default: false },
    idempotencyKey: { type: String, trim: true, sparse: true, unique: true },
    status: { type: String, enum: ['active', 'cancelled'], default: 'active', index: true },
    cancellationReason: { type: String, default: '' },
    remarks: { type: String, trim: true, default: '', maxlength: 1000 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

paymentSchema.index({ direction: 1, date: -1 });
paymentSchema.index({ company: 1, referenceNumber: 1 });
paymentSchema.index({ supplier: 1, referenceNumber: 1 });
paymentSchema.index({ company: 1, direction: 1, status: 1, date: -1 });
paymentSchema.index({ supplier: 1, direction: 1, status: 1, date: -1 });

export const Payment = mongoose.models.Payment || mongoose.model('Payment', paymentSchema);
