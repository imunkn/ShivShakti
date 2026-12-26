import { z } from 'zod';
import {
  Company,
  Supplier,
  Material,
  Project,
  SalesChallan,
  PurchaseChallan,
  SalesChallanItem,
  PurchaseChallanItem,
} from '../models/index.js';
import { ApiError, asyncHandler } from '../utils/apiError.js';
import { escapeRegex, parsePagination } from '../utils/sanitize.js';
import { logAudit } from '../utils/audit.js';

export const companySchema = z.object({
  companyName: z.string().min(1, 'Company name is required.').max(160).trim(),
  contactPerson: z.string().max(120).optional().default(''),
  mobile: z.string().max(30).optional().default(''),
  email: z.string().email().or(z.literal('')).optional().default(''),
  gstin: z.string().max(20).optional().default(''),
  billingAddress: z.string().max(500).optional().default(''),
  state: z.string().max(80).optional().default('Gujarat'),
  paymentTerms: z.string().max(100).optional().default('Monthly Credit'),
  creditPeriod: z.coerce.number().min(0).max(365).optional().default(30),
  openingBalance: z.coerce.number().optional().default(0),
  remarks: z.string().max(500).optional().default(''),
  isActive: z.boolean().optional().default(true),
});

export const supplierSchema = z.object({
  supplierName: z.string().min(1, 'Supplier name is required.').max(160).trim(),
  contactPerson: z.string().max(120).optional().default(''),
  mobile: z.string().max(30).optional().default(''),
  email: z.string().email().or(z.literal('')).optional().default(''),
  gstin: z.string().max(20).optional().default(''),
  address: z.string().max(500).optional().default(''),
  state: z.string().max(80).optional().default('Gujarat'),
  paymentTerms: z.string().max(100).optional().default('Credit'),
  creditPeriod: z.coerce.number().min(0).max(365).optional().default(30),
  openingBalance: z.coerce.number().optional().default(0),
  remarks: z.string().max(500).optional().default(''),
  isActive: z.boolean().optional().default(true),
});

export const materialSchema = z.object({
  materialName: z.string().min(1, 'Material name is required.').max(140).trim(),
  category: z.string().max(80).optional().default('Aggregate'),
  unit: z.enum(['Ton', 'Brass', 'CFT', 'CBM', 'KG', 'Bag', 'Piece', 'Custom']).optional().default('Ton'),
  customUnit: z.string().max(40).optional().default(''),
  hsnCode: z.string().max(20).optional().default(''),
  defaultPurchaseRate: z.coerce.number().min(0).optional().default(0),
  defaultSellingRate: z.coerce.number().min(0).optional().default(0),
  defaultGstRate: z.coerce.number().min(0).max(100).optional().default(5),
  description: z.string().max(500).optional().default(''),
  isActive: z.boolean().optional().default(true),
});

export const projectSchema = z.object({
  projectName: z.string().min(1, 'Project name is required.').max(160).trim(),
  company: z.string().min(1, 'Company is required.'),
  location: z.string().max(160).optional().default(''),
  address: z.string().max(500).optional().default(''),
  startDate: z.string().optional().nullable().default(null),
  endDate: z.string().optional().nullable().default(null),
  status: z.enum(['active', 'completed', 'on_hold', 'cancelled']).optional().default('active'),
  remarks: z.string().max(500).optional().default(''),
});

// ==================== COMPANIES ====================
export const listCompanies = asyncHandler(async (req, res) => {
  const { search = '', active, all } = req.query;
  const query = {};
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    query.$or = [{ companyName: rx }, { contactPerson: rx }, { mobile: rx }, { gstin: rx }, { state: rx }];
  }
  if (active === 'true') query.isActive = true;
  if (active === 'false') query.isActive = false;

  if (all === 'true') {
    const items = await Company.find(query).sort({ companyName: 1 }).lean();
    return res.json({ success: true, data: items });
  }

  const { page, limit, skip } = parsePagination(req.query, 25);
  const [items, total] = await Promise.all([
    Company.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Company.countDocuments(query),
  ]);

  res.json({ success: true, data: items, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
});

export const getCompany = asyncHandler(async (req, res) => {
  const company = await Company.findById(req.params.id).lean();
  if (!company) throw new ApiError(404, 'Company not found.');
  const projects = await Project.find({ company: company._id }).sort({ projectName: 1 }).lean();
  res.json({ success: true, data: { ...company, projects } });
});

export const createCompany = asyncHandler(async (req, res) => {
  const company = await Company.create(req.body);
  await logAudit({
    req,
    action: 'create',
    entityType: 'Company',
    entityId: company._id,
    entityRef: company.companyName,
    summary: `Created company ${company.companyName}`,
  });
  res.status(201).json({ success: true, message: 'Company created successfully.', data: company });
});

export const updateCompany = asyncHandler(async (req, res) => {
  const company = await Company.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
  if (!company) throw new ApiError(404, 'Company not found.');
  await logAudit({
    req,
    action: 'update',
    entityType: 'Company',
    entityId: company._id,
    entityRef: company.companyName,
    summary: `Updated company ${company.companyName}`,
  });
  res.json({ success: true, message: 'Company updated successfully.', data: company });
});

export const deleteCompany = asyncHandler(async (req, res) => {
  const hasSales = await SalesChallan.exists({ company: req.params.id });
  if (hasSales) {
    throw new ApiError(409, 'Cannot delete company with existing sales transactions. Deactivate it instead.');
  }
  const hasProjects = await Project.exists({ company: req.params.id });
  if (hasProjects) {
    throw new ApiError(409, 'Cannot delete company with linked projects. Remove or reassign projects first.');
  }
  const company = await Company.findByIdAndDelete(req.params.id);
  if (!company) throw new ApiError(404, 'Company not found.');
  await logAudit({
    req,
    action: 'delete',
    entityType: 'Company',
    entityId: company._id,
    entityRef: company.companyName,
    summary: `Deleted company ${company.companyName}`,
  });
  res.json({ success: true, message: 'Company deleted successfully.' });
});

// ==================== SUPPLIERS ====================
export const listSuppliers = asyncHandler(async (req, res) => {
  const { search = '', active, all } = req.query;
  const query = {};
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    query.$or = [{ supplierName: rx }, { contactPerson: rx }, { mobile: rx }, { gstin: rx }, { state: rx }];
  }
  if (active === 'true') query.isActive = true;
  if (active === 'false') query.isActive = false;

  if (all === 'true') {
    const items = await Supplier.find(query).sort({ supplierName: 1 }).lean();
    return res.json({ success: true, data: items });
  }

  const { page, limit, skip } = parsePagination(req.query, 25);
  const [items, total] = await Promise.all([
    Supplier.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Supplier.countDocuments(query),
  ]);

  res.json({ success: true, data: items, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
});

export const getSupplier = asyncHandler(async (req, res) => {
  const supplier = await Supplier.findById(req.params.id).lean();
  if (!supplier) throw new ApiError(404, 'Supplier not found.');
  res.json({ success: true, data: supplier });
});

export const createSupplier = asyncHandler(async (req, res) => {
  const supplier = await Supplier.create(req.body);
  await logAudit({
    req,
    action: 'create',
    entityType: 'Supplier',
    entityId: supplier._id,
    entityRef: supplier.supplierName,
    summary: `Created supplier ${supplier.supplierName}`,
  });
  res.status(201).json({ success: true, message: 'Supplier created successfully.', data: supplier });
});

export const updateSupplier = asyncHandler(async (req, res) => {
  const supplier = await Supplier.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
  if (!supplier) throw new ApiError(404, 'Supplier not found.');
  await logAudit({
    req,
    action: 'update',
    entityType: 'Supplier',
    entityId: supplier._id,
    entityRef: supplier.supplierName,
    summary: `Updated supplier ${supplier.supplierName}`,
  });
  res.json({ success: true, message: 'Supplier updated successfully.', data: supplier });
});

export const deleteSupplier = asyncHandler(async (req, res) => {
  const hasPurchases = await PurchaseChallan.exists({ supplier: req.params.id });
  if (hasPurchases) {
    throw new ApiError(409, 'Cannot delete supplier with existing purchase records. Deactivate it instead.');
  }
  const supplier = await Supplier.findByIdAndDelete(req.params.id);
  if (!supplier) throw new ApiError(404, 'Supplier not found.');
  await logAudit({
    req,
    action: 'delete',
    entityType: 'Supplier',
    entityId: supplier._id,
    entityRef: supplier.supplierName,
    summary: `Deleted supplier ${supplier.supplierName}`,
  });
  res.json({ success: true, message: 'Supplier deleted successfully.' });
});

// ==================== MATERIALS ====================
export const listMaterials = asyncHandler(async (req, res) => {
  const { search = '', active, category, all } = req.query;
  const query = {};
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    query.$or = [{ materialName: rx }, { category: rx }, { hsnCode: rx }, { unit: rx }];
  }
  if (category) query.category = category;
  if (active === 'true') query.isActive = true;
  if (active === 'false') query.isActive = false;

  if (all === 'true') {
    const items = await Material.find(query).sort({ materialName: 1 }).lean();
    return res.json({ success: true, data: items });
  }

  const { page, limit, skip } = parsePagination(req.query, 50);
  const [items, total] = await Promise.all([
    Material.find(query).sort({ materialName: 1 }).skip(skip).limit(limit).lean(),
    Material.countDocuments(query),
  ]);

  res.json({ success: true, data: items, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
});

export const getMaterial = asyncHandler(async (req, res) => {
  const material = await Material.findById(req.params.id).lean();
  if (!material) throw new ApiError(404, 'Material not found.');
  res.json({ success: true, data: material });
});

export const createMaterial = asyncHandler(async (req, res) => {
  const material = await Material.create(req.body);
  await logAudit({
    req,
    action: 'create',
    entityType: 'Material',
    entityId: material._id,
    entityRef: material.materialName,
    summary: `Created material ${material.materialName}`,
  });
  res.status(201).json({ success: true, message: 'Material created successfully.', data: material });
});

export const updateMaterial = asyncHandler(async (req, res) => {
  const material = await Material.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
  if (!material) throw new ApiError(404, 'Material not found.');
  await logAudit({
    req,
    action: 'update',
    entityType: 'Material',
    entityId: material._id,
    entityRef: material.materialName,
    summary: `Updated material ${material.materialName}`,
  });
  res.json({ success: true, message: 'Material updated successfully.', data: material });
});

export const deleteMaterial = asyncHandler(async (req, res) => {
  const used =
    (await SalesChallanItem.exists({ material: req.params.id })) ||
    (await PurchaseChallanItem.exists({ material: req.params.id }));
  if (used) {
    throw new ApiError(409, 'Cannot delete material used in transactions. Mark it inactive instead.');
  }
  const material = await Material.findByIdAndDelete(req.params.id);
  if (!material) throw new ApiError(404, 'Material not found.');
  await logAudit({
    req,
    action: 'delete',
    entityType: 'Material',
    entityId: material._id,
    entityRef: material.materialName,
    summary: `Deleted material ${material.materialName}`,
  });
  res.json({ success: true, message: 'Material deleted successfully.' });
});

// ==================== PROJECTS ====================
export const listProjects = asyncHandler(async (req, res) => {
  const { search = '', company, status, all } = req.query;
  const query = {};
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    query.$or = [{ projectName: rx }, { location: rx }];
  }
  if (company) query.company = company;
  if (status) query.status = status;

  if (all === 'true') {
    const items = await Project.find(query).populate('company', 'companyName state').sort({ projectName: 1 }).lean();
    return res.json({ success: true, data: items });
  }

  const { page, limit, skip } = parsePagination(req.query, 25);
  const [items, total] = await Promise.all([
    Project.find(query).populate('company', 'companyName state').sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Project.countDocuments(query),
  ]);

  res.json({ success: true, data: items, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
});

export const getProject = asyncHandler(async (req, res) => {
  const project = await Project.findById(req.params.id).populate('company', 'companyName state').lean();
  if (!project) throw new ApiError(404, 'Project not found.');
  res.json({ success: true, data: project });
});

export const createProject = asyncHandler(async (req, res) => {
  const payload = {
    ...req.body,
    startDate: req.body.startDate || null,
    endDate: req.body.endDate || null,
  };
  const project = await Project.create(payload);
  await project.populate('company', 'companyName state');
  await logAudit({
    req,
    action: 'create',
    entityType: 'Project',
    entityId: project._id,
    entityRef: project.projectName,
    summary: `Created project ${project.projectName}`,
  });
  res.status(201).json({ success: true, message: 'Project created successfully.', data: project });
});

export const updateProject = asyncHandler(async (req, res) => {
  const payload = {
    ...req.body,
    startDate: req.body.startDate || null,
    endDate: req.body.endDate || null,
  };
  const project = await Project.findByIdAndUpdate(req.params.id, payload, { new: true, runValidators: true }).populate(
    'company',
    'companyName state'
  );
  if (!project) throw new ApiError(404, 'Project not found.');
  await logAudit({
    req,
    action: 'update',
    entityType: 'Project',
    entityId: project._id,
    entityRef: project.projectName,
    summary: `Updated project ${project.projectName}`,
  });
  res.json({ success: true, message: 'Project updated successfully.', data: project });
});

export const deleteProject = asyncHandler(async (req, res) => {
  const used =
    (await SalesChallan.exists({ project: req.params.id })) ||
    (await PurchaseChallan.exists({ project: req.params.id }));
  if (used) {
    throw new ApiError(409, 'Cannot delete project linked to challans. Mark it completed or cancelled instead.');
  }
  const project = await Project.findByIdAndDelete(req.params.id);
  if (!project) throw new ApiError(404, 'Project not found.');
  await logAudit({
    req,
    action: 'delete',
    entityType: 'Project',
    entityId: project._id,
    entityRef: project.projectName,
    summary: `Deleted project ${project.projectName}`,
  });
  res.json({ success: true, message: 'Project deleted successfully.' });
});
