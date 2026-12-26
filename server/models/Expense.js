import mongoose from 'mongoose';

const expenseSchema = new mongoose.Schema(
  {
    expenseNumber: { type: String, required: true, unique: true, trim: true },
    date: { type: Date, required: true, index: true },
    category: {
      type: String,
      enum: ['Freight', 'Loading/Unloading', 'Diesel', 'Driver Allowance', 'Maintenance', 'Office', 'Other'],
      default: 'Freight',
    },
    amount: { type: Number, required: true, min: 0 },
    gstAmount: { type: Number, default: 0, min: 0 },
    totalAmount: { type: Number, required: true, min: 0 },
    project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', default: null },
    salesChallan: { type: mongoose.Schema.Types.ObjectId, ref: 'SalesChallan', default: null },
    purchaseChallan: { type: mongoose.Schema.Types.ObjectId, ref: 'PurchaseChallan', default: null },
    vehicleNumber: { type: String, uppercase: true, trim: true, default: '' },
    mode: { type: String, enum: ['cash', 'upi', 'bank_transfer', 'cheque', 'other'], default: 'cash' },
    referenceNumber: { type: String, trim: true, default: '' },
    description: { type: String, trim: true, default: '', maxlength: 500 },
    status: { type: String, enum: ['active', 'cancelled'], default: 'active' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

export const Expense = mongoose.models.Expense || mongoose.model('Expense', expenseSchema);
