import { useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Save, Download, Upload, Shield, Loader2, Image as ImageIcon, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { api, getApiError, downloadFileFromApi } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { INDIAN_STATES, GST_RATES, formatDate } from '../utils/format';
import { PageHeader, LoadingState } from '../components/UI';
import { BrandLogo } from '../components/BrandLogo';

const TABS = [
  { key: 'profile', label: 'Company Profile' },
  { key: 'gst', label: 'GST Configuration' },
  { key: 'numbering', label: 'Challan Numbering' },
  { key: 'invoice', label: 'Invoice Settings' },
  { key: 'fy', label: 'Financial Year' },
  { key: 'backup', label: 'Backup & Restore' },
  { key: 'audit', label: 'Audit Logs' },
  { key: 'security', label: 'Password' },
];

export default function SettingsPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'profile';
  const { refreshSettings, updateLogoState } = useAuth();

  const [config, setConfig] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [logoUploading, setLogoUploading] = useState(false);
  const [logoProgress, setLogoProgress] = useState(0);
  const [logoRemoving, setLogoRemoving] = useState(false);

  const [auditLogs, setAuditLogs] = useState([]);
  const [auditLoading, setAuditLoading] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [restoring, setRestoring] = useState(false);

  useEffect(() => {
    api
      .get('/settings')
      .then((r) => setConfig(r.data.data))
      .catch((err) => toast.error(getApiError(err)))
      .finally(() => setLoading(false));
  }, []);

  const loadAudit = useCallback(async () => {
    setAuditLoading(true);
    try {
      const res = await api.get('/audit-logs?limit=100');
      setAuditLogs(res.data.data || []);
    } catch (err) {
      toast.error(getApiError(err));
    } finally {
      setAuditLoading(false);
    }
  }, []);

  useEffect(() => {
    if (tab === 'audit') loadAudit();
  }, [tab, loadAudit]);

  const setField = (k, v) => setConfig((c) => ({ ...c, [k]: v }));
  const setNested = (group, k, v) => setConfig((c) => ({ ...c, [group]: { ...(c[group] || {}), [k]: v } }));

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.put('/settings', config);
      setConfig(res.data.data);
      await refreshSettings();
      toast.success('Settings saved successfully.');
    } catch (err) {
      toast.error(getApiError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleLogoUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const allowedTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/svg+xml'];
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    const allowedExts = ['png', 'jpg', 'jpeg', 'webp', 'svg'];
    if (!allowedTypes.includes(file.type) && !allowedExts.includes(ext)) {
      return toast.error('Unsupported format. Please choose PNG, JPG, JPEG, WEBP, or SVG.');
    }
    if (file.size > 2 * 1024 * 1024) {
      return toast.error('Logo file exceeds the 2 MB maximum size limit.');
    }

    const formData = new FormData();
    formData.append('logo', file);

    setLogoUploading(true);
    setLogoProgress(0);
    try {
      const res = await api.post('/settings/logo', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: (evt) => {
          if (evt.total) setLogoProgress(Math.round((evt.loaded / evt.total) * 100));
        },
      });
      const updatedLogo = res.data?.data?.logo;
      setConfig((prev) => ({ ...prev, logo: updatedLogo }));
      updateLogoState(updatedLogo);
      toast.success('Company logo updated across the application.');
    } catch (err) {
      toast.error(getApiError(err, 'Failed to upload company logo.'));
    } finally {
      setLogoUploading(false);
      setLogoProgress(0);
    }
  };

  const handleLogoRemove = async () => {
    setLogoRemoving(true);
    try {
      const res = await api.delete('/settings/logo');
      const clearedLogo = res.data?.data?.logo || { url: '', storageType: 'none' };
      setConfig((prev) => ({ ...prev, logo: clearedLogo }));
      updateLogoState(clearedLogo);
      toast.success('Custom company logo removed.');
    } catch (err) {
      toast.error(getApiError(err, 'Failed to remove company logo.'));
    } finally {
      setLogoRemoving(false);
    }
  };

  const handleBackup = async () => {
    try {
      await downloadFileFromApi('/settings/backup', `shivshakti_backup_${new Date().toISOString().slice(0, 10)}.json`);
      toast.success('Database backup downloaded.');
    } catch (err) {
      toast.error(getApiError(err));
    }
  };

  const handleRestore = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRestoring(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      await api.post('/settings/restore', { collections: parsed.collections, mode: 'merge' });
      toast.success('Backup restored cleanly (merge mode).');
    } catch (err) {
      toast.error(getApiError(err, 'Invalid backup file.'));
    } finally {
      setRestoring(false);
      e.target.value = '';
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post('/auth/change-password', { currentPassword, newPassword });
      toast.success('Password updated successfully.');
      setCurrentPassword('');
      setNewPassword('');
    } catch (err) {
      toast.error(getApiError(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading || !config) return <LoadingState />;

  return (
    <div className="space-y-4">
      <PageHeader title="System Settings" subtitle="Configure business profile, GST place-of-supply defaults, document numbering, backups, and audit logs." />

      <div className="flex flex-wrap gap-1.5 bg-white p-1.5 rounded-lg border border-slate-200">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setParams({ tab: t.key })}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold ${tab === t.key ? 'bg-[#0F2C59] text-white' : 'text-slate-600 hover:bg-slate-100'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {['profile', 'gst', 'numbering', 'invoice', 'fy'].includes(tab) && (
        <form onSubmit={handleSave} className="card p-5 space-y-4">
          {tab === 'profile' && (
            <>
              {/* Company Branding / Company Logo */}
              <div className="p-4 rounded-lg border border-slate-200 bg-slate-50/70 mb-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <div className="w-20 h-20 rounded-lg bg-white border border-slate-200 flex items-center justify-center p-2 shrink-0 overflow-hidden">
                      {config.logo?.url ? (
                        <img
                          src={config.logo.url}
                          alt="Active Company Logo"
                          className="max-h-full max-w-full w-auto h-auto object-contain"
                        />
                      ) : (
                        <BrandLogo compact light={false} showText={false} />
                      )}
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-[#0F2C59]">Company Branding / Company Logo</h3>
                      <p className="text-xs text-slate-600 mt-0.5">
                        {config.logo?.url
                          ? `Active logo (${config.logo.mimeType || 'image'} • ${((config.logo.size || 0) / 1024).toFixed(1)} KB)`
                          : 'Using default SHIVSHAKTI ENTERPRISE emblem'}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-1">
                        Supported formats: PNG (transparent supported), JPG, JPEG, WEBP, SVG • Max size: 2 MB
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <label className="btn-navy text-xs cursor-pointer">
                      {logoUploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ImageIcon className="w-4 h-4" />}
                      {config.logo?.url ? 'Change Logo' : 'Upload Logo'}
                      <input
                        type="file"
                        accept=".png,.jpg,.jpeg,.webp,.svg,image/png,image/jpeg,image/webp,image/svg+xml"
                        className="hidden"
                        disabled={logoUploading || logoRemoving}
                        onChange={handleLogoUpload}
                      />
                    </label>
                    {config.logo?.url && (
                      <button
                        type="button"
                        onClick={handleLogoRemove}
                        disabled={logoUploading || logoRemoving}
                        className="btn-secondary text-xs text-red-600 hover:bg-red-50 border-red-200"
                      >
                        {logoRemoving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                        Remove Logo
                      </button>
                    )}
                  </div>
                </div>

                {logoUploading && (
                  <div className="mt-3">
                    <div className="flex justify-between text-[11px] text-slate-600 mb-1">
                      <span>Uploading logo...</span>
                      <span>{logoProgress}%</span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                      <div className="h-full bg-[#F26419] transition-all" style={{ width: `${logoProgress}%` }} />
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div><label className="label-text">Business Name</label><input className="input-field" value={config.businessName || ''} onChange={(e) => setField('businessName', e.target.value)} /></div>
              <div><label className="label-text">Tagline</label><input className="input-field" value={config.tagline || ''} onChange={(e) => setField('tagline', e.target.value)} /></div>
              <div><label className="label-text">Phone</label><input className="input-field" value={config.phone || ''} onChange={(e) => setField('phone', e.target.value)} /></div>
              <div><label className="label-text">Email</label><input className="input-field" value={config.email || ''} onChange={(e) => setField('email', e.target.value)} /></div>
              <div><label className="label-text">GSTIN</label><input className="input-field uppercase font-mono" value={config.gstin || ''} onChange={(e) => setField('gstin', e.target.value.toUpperCase())} /></div>
              <div><label className="label-text">PAN</label><input className="input-field uppercase font-mono" value={config.pan || ''} onChange={(e) => setField('pan', e.target.value.toUpperCase())} /></div>
              <div><label className="label-text">City</label><input className="input-field" value={config.city || ''} onChange={(e) => setField('city', e.target.value)} /></div>
              <div>
                <label className="label-text">Business State (GST Place of Supply)</label>
                <select className="input-field" value={config.state || 'Gujarat'} onChange={(e) => setField('state', e.target.value)}>
                  {INDIAN_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div className="sm:col-span-2"><label className="label-text">Address</label><textarea rows={2} className="input-field" value={config.address || ''} onChange={(e) => setField('address', e.target.value)} /></div>
              <div><label className="label-text">Bank Name</label><input className="input-field" value={config.bankDetails?.bankName || ''} onChange={(e) => setNested('bankDetails', 'bankName', e.target.value)} /></div>
              <div><label className="label-text">Account Number</label><input className="input-field font-mono" value={config.bankDetails?.accountNumber || ''} onChange={(e) => setNested('bankDetails', 'accountNumber', e.target.value)} /></div>
              <div><label className="label-text">IFSC Code</label><input className="input-field font-mono uppercase" value={config.bankDetails?.ifscCode || ''} onChange={(e) => setNested('bankDetails', 'ifscCode', e.target.value.toUpperCase())} /></div>
              <div><label className="label-text">Branch</label><input className="input-field" value={config.bankDetails?.branch || ''} onChange={(e) => setNested('bankDetails', 'branch', e.target.value)} /></div>
            </div>
            </>
          )}

          {tab === 'gst' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="label-text">Default GST Rate (%)</label>
                <select className="input-field" value={config.defaultGstRate ?? 5} onChange={(e) => setField('defaultGstRate', Number(e.target.value))}>
                  {GST_RATES.map((g) => <option key={g} value={g}>{g}%</option>)}
                </select>
              </div>
              <div>
                <label className="label-text">Default GST Mode</label>
                <select className="input-field" value={config.defaultGstMode || 'exclusive'} onChange={(e) => setField('defaultGstMode', e.target.value)}>
                  <option value="exclusive">GST Exclusive</option>
                  <option value="inclusive">GST Inclusive</option>
                </select>
              </div>
              <div>
                <label className="label-text">Default Credit Days</label>
                <input type="number" min="0" className="input-field" value={config.defaultCreditDays ?? 30} onChange={(e) => setField('defaultCreditDays', Number(e.target.value))} />
              </div>
            </div>
          )}

          {tab === 'numbering' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div><label className="label-text">Sales Challan Prefix</label><input className="input-field uppercase font-mono" value={config.numbering?.salesChallanPrefix || 'SC'} onChange={(e) => setNested('numbering', 'salesChallanPrefix', e.target.value.toUpperCase())} /></div>
              <div><label className="label-text">Purchase Challan Prefix</label><input className="input-field uppercase font-mono" value={config.numbering?.purchaseChallanPrefix || 'PC'} onChange={(e) => setNested('numbering', 'purchaseChallanPrefix', e.target.value.toUpperCase())} /></div>
              <div><label className="label-text">Invoice Prefix</label><input className="input-field uppercase font-mono" value={config.numbering?.invoicePrefix || 'INV'} onChange={(e) => setNested('numbering', 'invoicePrefix', e.target.value.toUpperCase())} /></div>
              <div><label className="label-text">Receipt Prefix</label><input className="input-field uppercase font-mono" value={config.numbering?.receiptPrefix || 'RCP'} onChange={(e) => setNested('numbering', 'receiptPrefix', e.target.value.toUpperCase())} /></div>
              <div><label className="label-text">Payment Prefix</label><input className="input-field uppercase font-mono" value={config.numbering?.paymentPrefix || 'PAY'} onChange={(e) => setNested('numbering', 'paymentPrefix', e.target.value.toUpperCase())} /></div>
            </div>
          )}

          {tab === 'invoice' && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-6 text-sm">
                <label className="flex items-center gap-2"><input type="checkbox" checked={config.invoiceSettings?.roundOffInvoice !== false} onChange={(e) => setNested('invoiceSettings', 'roundOffInvoice', e.target.checked)} /> Auto Round-Off Invoice Total</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={config.invoiceSettings?.showBankDetails !== false} onChange={(e) => setNested('invoiceSettings', 'showBankDetails', e.target.checked)} /> Show Bank Details on PDF</label>
              </div>
              <div><label className="label-text">Terms &amp; Conditions</label><textarea rows={4} className="input-field" value={config.invoiceSettings?.termsAndConditions || ''} onChange={(e) => setNested('invoiceSettings', 'termsAndConditions', e.target.value)} /></div>
              <div><label className="label-text">Invoice Footer Signatory Line</label><input className="input-field" value={config.invoiceSettings?.footerNote || ''} onChange={(e) => setNested('invoiceSettings', 'footerNote', e.target.value)} /></div>
            </div>
          )}

          {tab === 'fy' && (
            <div className="max-w-sm">
              <label className="label-text">Financial Year Start Month</label>
              <select className="input-field" value={config.financialYearStartMonth || 4} onChange={(e) => setField('financialYearStartMonth', Number(e.target.value))}>
                <option value={4}>April (Standard Indian FY: Apr – Mar)</option>
                <option value={1}>January (Calendar Year: Jan – Dec)</option>
              </select>
            </div>
          )}

          <div className="pt-2 border-t border-slate-100 flex justify-end">
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              Save Settings
            </button>
          </div>
        </form>
      )}

      {tab === 'backup' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="card p-5 space-y-3">
            <h3 className="text-sm font-bold text-[#0F2C59]">Export Full Backup (JSON)</h3>
            <p className="text-xs text-slate-600">Download a complete snapshot of all MongoDB collections including companies, suppliers, materials, challans, invoices, payments, and settings.</p>
            <button type="button" onClick={handleBackup} className="btn-navy"><Download className="w-4 h-4" /> Download Backup JSON</button>
          </div>
          <div className="card p-5 space-y-3">
            <h3 className="text-sm font-bold text-[#0F2C59]">Restore From Backup</h3>
            <p className="text-xs text-slate-600">Upload a previously exported SHIVSHAKTI ENTERPRISE JSON backup. Restores using safe merge (upsert) mode without deleting newer records.</p>
            <label className="btn-secondary cursor-pointer inline-flex">
              {restoring ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              Upload Backup JSON
              <input type="file" accept="application/json,.json" className="hidden" onChange={handleRestore} disabled={restoring} />
            </label>
          </div>
        </div>
      )}

      {tab === 'audit' && (
        <div className="card overflow-hidden">
          {auditLoading ? <LoadingState /> : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr>
                    <th className="th-cell">Time</th>
                    <th className="th-cell">User</th>
                    <th className="th-cell">Action</th>
                    <th className="th-cell">Entity</th>
                    <th className="th-cell">Reference</th>
                    <th className="th-cell">Summary</th>
                  </tr>
                </thead>
                <tbody>
                  {auditLogs.length === 0 ? (
                    <tr><td colSpan={6} className="td-cell text-center text-slate-400 py-8">No audit logs recorded yet.</td></tr>
                  ) : auditLogs.map((log) => (
                    <tr key={log._id} className="hover:bg-slate-50">
                      <td className="td-cell">{formatDate(log.createdAt)}</td>
                      <td className="td-cell font-medium">{log.userName}</td>
                      <td className="td-cell uppercase text-[10px] font-bold text-[#0F2C59]">{log.action}</td>
                      <td className="td-cell">{log.entityType}</td>
                      <td className="td-cell font-mono">{log.entityRef || '-'}</td>
                      <td className="td-cell max-w-md truncate">{log.summary}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'security' && (
        <form onSubmit={handleChangePassword} className="card p-5 max-w-md space-y-4">
          <div className="flex items-center gap-2 text-sm font-bold text-[#0F2C59]"><Shield className="w-4 h-4" /> Change Account Password</div>
          <div><label className="label-text">Current Password</label><input type="password" required className="input-field" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} /></div>
          <div><label className="label-text">New Password (min 8 characters)</label><input type="password" required minLength={8} className="input-field" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} /></div>
          <button type="submit" disabled={saving} className="btn-primary">Update Password</button>
        </form>
      )}
    </div>
  );
}
