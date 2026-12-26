import mongoose from 'mongoose';

const materialSchema = new mongoose.Schema(
  {
    materialName: { type: String, required: true, trim: true, maxlength: 140 },
    category: {
      type: String,
      trim: true,
      default: 'Aggregate',
      maxlength: 80,
    },
    unit: {
      type: String,
      enum: ['Ton', 'Brass', 'CFT', 'CBM', 'KG', 'Bag', 'Piece', 'Custom'],
      default: 'Ton',
    },
    customUnit: { type: String, trim: true, default: '', maxlength: 40 },
    hsnCode: { type: String, trim: true, default: '', maxlength: 20 },
    defaultPurchaseRate: { type: Number, default: 0, min: 0 },
    defaultSellingRate: { type: Number, default: 0, min: 0 },
    defaultGstRate: { type: Number, default: 5, min: 0, max: 100 },
    description: { type: String, trim: true, default: '', maxlength: 500 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

materialSchema.index({ materialName: 1 });
materialSchema.index({ category: 1 });
materialSchema.index({ isActive: 1 });

export const Material = mongoose.models.Material || mongoose.model('Material', materialSchema);
