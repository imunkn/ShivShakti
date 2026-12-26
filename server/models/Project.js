import mongoose from 'mongoose';

const projectSchema = new mongoose.Schema(
  {
    projectName: { type: String, required: true, trim: true, maxlength: 160 },
    company: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true },
    location: { type: String, trim: true, default: '', maxlength: 160 },
    address: { type: String, trim: true, default: '', maxlength: 500 },
    startDate: { type: Date, default: null },
    endDate: { type: Date, default: null },
    status: {
      type: String,
      enum: ['active', 'completed', 'on_hold', 'cancelled'],
      default: 'active',
    },
    remarks: { type: String, trim: true, default: '', maxlength: 500 },
  },
  { timestamps: true }
);

projectSchema.index({ company: 1, projectName: 1 });
projectSchema.index({ status: 1 });

export const Project = mongoose.models.Project || mongoose.model('Project', projectSchema);
