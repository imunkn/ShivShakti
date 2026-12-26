import express from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { authLimiter } from '../middleware/rateLimiter.js';
import { getDBStatus, connectDB } from '../config/db.js';
import { env, validateEnv } from '../config/env.js';
import * as authCtrl from '../controllers/authController.js';
import * as masterCtrl from '../controllers/masterController.js';
import { getDashboardSummary } from '../controllers/dashboardController.js';
import * as salesCtrl from '../controllers/salesController.js';
import * as purchaseCtrl from '../controllers/purchaseController.js';
import * as invoiceCtrl from '../controllers/invoiceController.js';
import * as paymentCtrl from '../controllers/paymentController.js';
import * as laCtrl from '../controllers/ledgerAnalyticsController.js';
import * as reportCtrl from '../controllers/reportController.js';
import * as settingsCtrl from '../controllers/settingsController.js';
import * as expenseCtrl from '../controllers/expenseController.js';

const router = express.Router();

// ==================== HEALTH CHECK ====================
router.get('/health', async (_req, res) => {
  let dbError = null;
  if (env.MONGODB_URI) {
    try {
      await connectDB();
    } catch (err) {
      dbError = String(err?.message || 'Connection failed').replace(/mongodb(\+srv)?:\/\/[^@]+@/gi, 'mongodb$1://***@');
    }
  } else {
    dbError = 'MONGODB_URI environment variable is not set.';
  }

  res.json({
    success: true,
    service: 'SHIVSHAKTI ENTERPRISE API',
    status: 'ok',
    timestamp: new Date().toISOString(),
    db: {
      ...getDBStatus(),
      ...(!env.isProd && dbError ? { error: dbError } : {}),
    },
    ...(env.isProd ? {} : { envWarnings: validateEnv() }),
  });
});

// ==================== AUTH & PUBLIC BRANDING ====================
router.get('/auth/setup-status', authCtrl.getSetupStatus);
router.get('/settings/logo', settingsCtrl.getLogo);
router.post('/auth/setup', authLimiter, validateBody(authCtrl.setupAdminSchema), authCtrl.setupAdmin);
router.post('/auth/login', authLimiter, validateBody(authCtrl.loginSchema), authCtrl.login);
router.post('/auth/forgot-password', authLimiter, validateBody(authCtrl.forgotPasswordSchema), authCtrl.forgotPassword);
router.post('/auth/reset-password', authLimiter, validateBody(authCtrl.resetPasswordSchema), authCtrl.resetPassword);
router.post('/auth/logout', authCtrl.logout);
router.get('/auth/me', requireAuth, authCtrl.getMe);
router.post('/auth/change-password', requireAuth, validateBody(authCtrl.changePasswordSchema), authCtrl.changePassword);
router.get('/auth/users', requireAuth, requireRole('admin'), authCtrl.listUsers);
router.post('/auth/users', requireAuth, requireRole('admin'), validateBody(authCtrl.registerSchema), authCtrl.createUser);

// Everything below requires authentication
router.use(requireAuth);

// ==================== DASHBOARD ====================
router.get('/dashboard', getDashboardSummary);

// ==================== COMPANIES ====================
router.get('/companies', masterCtrl.listCompanies);
router.get('/companies/:id', masterCtrl.getCompany);
router.post('/companies', validateBody(masterCtrl.companySchema), masterCtrl.createCompany);
router.put('/companies/:id', validateBody(masterCtrl.companySchema), masterCtrl.updateCompany);
router.delete('/companies/:id', requireRole('admin', 'accountant'), masterCtrl.deleteCompany);

// ==================== SUPPLIERS ====================
router.get('/suppliers', masterCtrl.listSuppliers);
router.get('/suppliers/:id', masterCtrl.getSupplier);
router.post('/suppliers', validateBody(masterCtrl.supplierSchema), masterCtrl.createSupplier);
router.put('/suppliers/:id', validateBody(masterCtrl.supplierSchema), masterCtrl.updateSupplier);
router.delete('/suppliers/:id', requireRole('admin', 'accountant'), masterCtrl.deleteSupplier);

// ==================== MATERIALS ====================
router.get('/materials', masterCtrl.listMaterials);
router.get('/materials/:id', masterCtrl.getMaterial);
router.post('/materials', validateBody(masterCtrl.materialSchema), masterCtrl.createMaterial);
router.put('/materials/:id', validateBody(masterCtrl.materialSchema), masterCtrl.updateMaterial);
router.delete('/materials/:id', requireRole('admin', 'accountant'), masterCtrl.deleteMaterial);

// ==================== PROJECTS ====================
router.get('/projects', masterCtrl.listProjects);
router.get('/projects/:id', masterCtrl.getProject);
router.post('/projects', validateBody(masterCtrl.projectSchema), masterCtrl.createProject);
router.put('/projects/:id', validateBody(masterCtrl.projectSchema), masterCtrl.updateProject);
router.delete('/projects/:id', requireRole('admin', 'accountant'), masterCtrl.deleteProject);

// ==================== SALES ====================
router.get('/sales/latest-rate', salesCtrl.getLatestPurchaseRate);
router.get('/sales/export', salesCtrl.exportSalesRegister);
router.get('/sales', salesCtrl.listSalesChallans);
router.get('/sales/:id', salesCtrl.getSalesChallan);
router.post('/sales', validateBody(salesCtrl.createSalesChallanSchema), salesCtrl.createSalesChallan);
router.put('/sales/:id', validateBody(salesCtrl.updateSalesMetaSchema), salesCtrl.updateSalesChallanMeta);
router.post('/sales/:id/cancel', requireRole('admin', 'accountant'), validateBody(salesCtrl.cancelReasonSchema), salesCtrl.cancelSalesChallan);

// ==================== PURCHASES ====================
router.get('/purchases/available-items', purchaseCtrl.getAvailablePurchaseItems);
router.get('/purchases/export', purchaseCtrl.exportPurchaseRegister);
router.get('/purchases', purchaseCtrl.listPurchaseChallans);
router.get('/purchases/:id', purchaseCtrl.getPurchaseChallan);
router.post('/purchases', validateBody(purchaseCtrl.createPurchaseChallanSchema), purchaseCtrl.createPurchaseChallan);
router.put('/purchases/:id', validateBody(purchaseCtrl.updatePurchaseMetaSchema), purchaseCtrl.updatePurchaseChallan);
router.post('/purchases/:id/cancel', requireRole('admin', 'accountant'), validateBody(salesCtrl.cancelReasonSchema), purchaseCtrl.cancelPurchaseChallan);

// ==================== MONTHLY INVOICES ====================
router.get('/invoices/unbilled', invoiceCtrl.getUnbilledChallans);
router.get('/invoices', invoiceCtrl.listInvoices);
router.get('/invoices/:id/pdf', invoiceCtrl.downloadInvoicePdf);
router.get('/invoices/:id/csv', invoiceCtrl.downloadInvoiceCsv);
router.get('/invoices/:id', invoiceCtrl.getInvoice);
router.post('/invoices', validateBody(invoiceCtrl.createInvoiceSchema), invoiceCtrl.createInvoice);
router.post('/invoices/:id/cancel', requireRole('admin', 'accountant'), validateBody(salesCtrl.cancelReasonSchema), invoiceCtrl.cancelInvoice);

// ==================== PAYMENTS ====================
router.get('/payments/pending-documents', paymentCtrl.getPendingDocuments);
router.get('/payments/outstanding/:type', paymentCtrl.getOutstandingSummary);
router.get('/payments', paymentCtrl.listPayments);
router.post('/payments', validateBody(paymentCtrl.createPaymentSchema), paymentCtrl.createPayment);
router.post('/payments/:id/cancel', requireRole('admin', 'accountant'), validateBody(salesCtrl.cancelReasonSchema), paymentCtrl.cancelPayment);

// ==================== LEDGERS & ANALYTICS ====================
router.get('/ledgers/company/:companyId', laCtrl.companyLedgerHandler);
router.get('/ledgers/supplier/:supplierId', laCtrl.supplierLedgerHandler);
router.get('/analytics', laCtrl.getAnalytics);

// ==================== REPORTS (17 Reports + CSV/PDF) ====================
router.get('/reports/types', (_req, res) => res.json({ success: true, data: reportCtrl.REPORT_TYPES }));
router.get('/reports/:type/export', reportCtrl.exportReport);
router.get('/reports/:type', reportCtrl.runReport);

// ==================== EXPENSES ====================
router.get('/expenses', expenseCtrl.listExpenses);
router.post('/expenses', validateBody(expenseCtrl.createExpenseSchema), expenseCtrl.createExpense);
router.post('/expenses/:id/cancel', requireRole('admin', 'accountant'), validateBody(salesCtrl.cancelReasonSchema), expenseCtrl.cancelExpense);

// ==================== SETTINGS, AUDIT & BACKUP ====================
router.get('/settings', settingsCtrl.getSettings);
router.put('/settings', requireRole('admin', 'accountant'), validateBody(settingsCtrl.updateSettingsSchema), settingsCtrl.updateSettings);
router.post(
  '/settings/logo',
  requireRole('admin'),
  express.raw({ type: ['multipart/form-data', 'image/*'], limit: '2.5mb' }),
  settingsCtrl.uploadLogo
);
router.delete('/settings/logo', requireRole('admin'), settingsCtrl.removeLogo);
router.get('/settings/backup', requireRole('admin'), settingsCtrl.exportBackup);
router.post('/settings/restore', requireRole('admin'), validateBody(settingsCtrl.restoreBackupSchema), settingsCtrl.restoreBackup);
router.get('/audit-logs', requireRole('admin', 'accountant'), settingsCtrl.listAuditLogs);

export default router;
