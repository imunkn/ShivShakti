import { useState, useEffect, useCallback } from 'react';
import { Plus, Search, Pencil, Trash2, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { api, getApiError } from '../services/api';
import { INDIAN_STATES, MATERIAL_UNITS, MATERIAL_CATEGORIES, GST_RATES, formatINR, toQueryString } from '../utils/format';
import { PageHeader, Modal, ConfirmDialog, StatusBadge, LoadingState, EmptyState, Pagination } from '../components/UI';

const CONFIGS = {
  companies: {
    title: 'Companies',
    singular: 'Company',
    subtitle: 'Manage customer companies, GSTIN, credit periods, and opening balances.',
    endpoint: '/companies',
    defaults: {
      companyName: '', contactPerson: '', mobile: '', email: '', gstin: '',
      billingAddress: '', state: 'Gujarat', paymentTerms: 'Monthly Credit',
      creditPeriod: 30, openingBalance: 0, remarks: '', isActive: true,
    },
  },
  suppliers: {
    title: 'Suppliers',
    singular: 'Supplier',
    subtitle: 'Manage material suppliers, payment terms, GSTIN, and opening payables.',
    endpoint: '/suppliers',
    defaults: {
      supplierName: '', contactPerson: '', mobile: '', email: '', gstin: '',
      address: '', state: 'Gujarat', paymentTerms: 'Credit',
      creditPeriod: 30, openingBalance: 0, remarks: '', isActive: true,
    },
  },
  materials: {
    title: 'Materials',
    singular: 'Material',
    subtitle: 'Manage Sand (Reti), Kapchi, Stone Chips, Steel Rods, Cement, and custom materials.',
    endpoint: '/materials',
    defaults: {
      materialName: '', category: 'Aggregate', unit: 'Ton', customUnit: '', hsnCode: '',
      defaultPurchaseRate: 0, defaultSellingRate: 0, defaultGstRate: 5, description: '', isActive: true,
    },
  },
  projects: {
    title: 'Projects',
    singular: 'Project',
    subtitle: 'Manage multiple construction sites and projects per company.',
    endpoint: '/projects',
    defaults: {
      projectName: '', company: '', location: '', address: '',
      startDate: '', endDate: '', status: 'active', remarks: '',
    },
  },
};

export default function MasterDataPage({ entity }) {
  const cfg = CONFIGS[entity] || CONFIGS.companies;
  const [rows, setRows] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(cfg.defaults);
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get(`${cfg.endpoint}${toQueryString({ search, page, limit: 25 })}`);
      setRows(res.data.data || []);
      setPagination(res.data.pagination || null);
    } catch (err) {
      toast.error(getApiError(err));
    } finally {
      setLoading(false);
    }
  }, [cfg.endpoint, search, page]);

  useEffect(() => {
    setPage(1);
    setSearch('');
  }, [entity]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (entity === 'projects') {
      api.get('/companies?all=true&active=true').then((r) => setCompanies(r.data.data || [])).catch(() => {});
    }
  }, [entity]);

  const openCreate = () => {
    setEditing(null);
    setForm(cfg.defaults);
    setModalOpen(true);
  };

  const openEdit = (row) => {
    setEditing(row);
    const next = { ...cfg.defaults, ...row };
    if (entity === 'projects') {
      next.company = row.company?._id || row.company || '';
      next.startDate = row.startDate ? String(row.startDate).slice(0, 10) : '';
      next.endDate = row.endDate ? String(row.endDate).slice(0, 10) : '';
    }
    setForm(next);
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        await api.put(`${cfg.endpoint}/${editing._id}`, form);
        toast.success(`${cfg.singular} updated successfully.`);
      } else {
        await api.post(cfg.endpoint, form);
        toast.success(`${cfg.singular} created successfully.`);
      }
      setModalOpen(false);
      loadData();
    } catch (err) {
      toast.error(getApiError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`${cfg.endpoint}/${deleteTarget._id}`);
      toast.success(`${cfg.singular} deleted successfully.`);
      setDeleteTarget(null);
      loadData();
    } catch (err) {
      toast.error(getApiError(err));
    } finally {
      setDeleting(false);
    }
  };

  const setField = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <div>
      <PageHeader
        title={cfg.title}
        subtitle={cfg.subtitle}
        actions={
          <button type="button" onClick={openCreate} className="btn-primary">
            <Plus className="w-4 h-4" />
            Add {cfg.singular}
          </button>
        }
      />

      <div className="card overflow-hidden">
        <div className="p-3 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center gap-2 bg-slate-50/50">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder={`Search ${cfg.title.toLowerCase()}...`}
              className="input-field pl-9"
            />
          </div>
        </div>

        {loading ? (
          <LoadingState />
        ) : rows.length === 0 ? (
          <EmptyState
            title={`No ${cfg.title.toLowerCase()} found`}
            action={<button type="button" onClick={openCreate} className="btn-primary"><Plus className="w-4 h-4" />Add {cfg.singular}</button>}
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr>
                    {(entity === 'companies' || entity === 'suppliers') && (
                      <>
                        <th className="th-cell">Name</th>
                        <th className="th-cell">Contact</th>
                        <th className="th-cell">Mobile</th>
                        <th className="th-cell">GSTIN</th>
                        <th className="th-cell">State</th>
                        <th className="th-cell text-right">Credit Days</th>
                        <th className="th-cell text-right">Opening Bal.</th>
                        <th className="th-cell">Status</th>
                      </>
                    )}
                    {entity === 'materials' && (
                      <>
                        <th className="th-cell">Material Name</th>
                        <th className="th-cell">Category</th>
                        <th className="th-cell">Unit</th>
                        <th className="th-cell">HSN</th>
                        <th className="th-cell text-right">Default Buy</th>
                        <th className="th-cell text-right">Default Sale</th>
                        <th className="th-cell text-right">GST %</th>
                        <th className="th-cell">Status</th>
                      </>
                    )}
                    {entity === 'projects' && (
                      <>
                        <th className="th-cell">Project Name</th>
                        <th className="th-cell">Company</th>
                        <th className="th-cell">Location</th>
                        <th className="th-cell">Status</th>
                      </>
                    )}
                    <th className="th-cell text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row._id} className="hover:bg-slate-50">
                      {(entity === 'companies' || entity === 'suppliers') && (
                        <>
                          <td className="td-cell font-semibold text-[#0F2C59]">{row.companyName || row.supplierName}</td>
                          <td className="td-cell">{row.contactPerson || '-'}</td>
                          <td className="td-cell">{row.mobile || '-'}</td>
                          <td className="td-cell font-mono text-xs">{row.gstin || '-'}</td>
                          <td className="td-cell">{row.state || '-'}</td>
                          <td className="td-cell text-right tabular-nums">{row.creditPeriod ?? 30} d</td>
                          <td className="td-cell text-right tabular-nums">{formatINR(row.openingBalance)}</td>
                          <td className="td-cell"><StatusBadge value={row.isActive ? 'active' : 'inactive'} /></td>
                        </>
                      )}
                      {entity === 'materials' && (
                        <>
                          <td className="td-cell font-semibold text-[#0F2C59]">{row.materialName}</td>
                          <td className="td-cell">{row.category}</td>
                          <td className="td-cell">{row.unit === 'Custom' ? row.customUnit || 'Custom' : row.unit}</td>
                          <td className="td-cell font-mono text-xs">{row.hsnCode || '-'}</td>
                          <td className="td-cell text-right tabular-nums">{formatINR(row.defaultPurchaseRate)}</td>
                          <td className="td-cell text-right tabular-nums">{formatINR(row.defaultSellingRate)}</td>
                          <td className="td-cell text-right tabular-nums">{row.defaultGstRate}%</td>
                          <td className="td-cell"><StatusBadge value={row.isActive ? 'active' : 'inactive'} /></td>
                        </>
                      )}
                      {entity === 'projects' && (
                        <>
                          <td className="td-cell font-semibold text-[#0F2C59]">{row.projectName}</td>
                          <td className="td-cell">{row.company?.companyName || '-'}</td>
                          <td className="td-cell">{row.location || '-'}</td>
                          <td className="td-cell"><StatusBadge value={row.status} /></td>
                        </>
                      )}
                      <td className="td-cell text-right">
                        <div className="inline-flex items-center gap-1">
                          <button type="button" onClick={() => openEdit(row)} className="p-1.5 rounded text-slate-600 hover:bg-slate-200 hover:text-[#0F2C59]" title="Edit">
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button type="button" onClick={() => setDeleteTarget(row)} className="p-1.5 rounded text-slate-500 hover:bg-red-50 hover:text-red-600" title="Delete">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination pagination={pagination} onPageChange={setPage} />
          </>
        )}
      </div>

      {/* Add/Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={`${editing ? 'Edit' : 'Add'} ${cfg.singular}`}
        size="lg"
        footer={
          <>
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" form="master-form" disabled={saving} className="btn-primary">
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              {editing ? 'Save Changes' : `Create ${cfg.singular}`}
            </button>
          </>
        }
      >
        <form id="master-form" onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {(entity === 'companies' || entity === 'suppliers') && (
            <>
              <div className="sm:col-span-2">
                <label className="label-text">{entity === 'companies' ? 'Company Name *' : 'Supplier Name *'}</label>
                <input
                  type="text"
                  required
                  className="input-field"
                  value={entity === 'companies' ? form.companyName : form.supplierName}
                  onChange={(e) => setField(entity === 'companies' ? 'companyName' : 'supplierName', e.target.value)}
                />
              </div>
              <div>
                <label className="label-text">Contact Person</label>
                <input type="text" className="input-field" value={form.contactPerson} onChange={(e) => setField('contactPerson', e.target.value)} />
              </div>
              <div>
                <label className="label-text">Mobile</label>
                <input type="text" className="input-field" value={form.mobile} onChange={(e) => setField('mobile', e.target.value)} />
              </div>
              <div>
                <label className="label-text">Email</label>
                <input type="email" className="input-field" value={form.email} onChange={(e) => setField('email', e.target.value)} />
              </div>
              <div>
                <label className="label-text">GSTIN</label>
                <input type="text" className="input-field uppercase font-mono" maxLength={15} value={form.gstin} onChange={(e) => setField('gstin', e.target.value.toUpperCase())} />
              </div>
              <div>
                <label className="label-text">State *</label>
                <select className="input-field" value={form.state} onChange={(e) => setField('state', e.target.value)}>
                  {INDIAN_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <label className="label-text">Payment Terms</label>
                <input type="text" className="input-field" value={form.paymentTerms} onChange={(e) => setField('paymentTerms', e.target.value)} />
              </div>
              <div>
                <label className="label-text">Credit Period (Days)</label>
                <input type="number" min="0" max="365" className="input-field" value={form.creditPeriod} onChange={(e) => setField('creditPeriod', Number(e.target.value))} />
              </div>
              <div>
                <label className="label-text">Opening Balance (₹)</label>
                <input type="number" step="0.01" className="input-field" value={form.openingBalance} onChange={(e) => setField('openingBalance', Number(e.target.value))} />
              </div>
              <div className="sm:col-span-2">
                <label className="label-text">{entity === 'companies' ? 'Billing Address' : 'Address'}</label>
                <textarea rows={2} className="input-field" value={entity === 'companies' ? form.billingAddress : form.address} onChange={(e) => setField(entity === 'companies' ? 'billingAddress' : 'address', e.target.value)} />
              </div>
              <div className="sm:col-span-2">
                <label className="label-text">Remarks</label>
                <input type="text" className="input-field" value={form.remarks} onChange={(e) => setField('remarks', e.target.value)} />
              </div>
              <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input type="checkbox" checked={Boolean(form.isActive)} onChange={(e) => setField('isActive', e.target.checked)} className="rounded" />
                Active
              </label>
            </>
          )}

          {entity === 'materials' && (
            <>
              <div className="sm:col-span-2">
                <label className="label-text">Material Name *</label>
                <input type="text" required className="input-field" value={form.materialName} onChange={(e) => setField('materialName', e.target.value)} placeholder="e.g. Sand (Reti)" />
              </div>
              <div>
                <label className="label-text">Category</label>
                <select className="input-field" value={form.category} onChange={(e) => setField('category', e.target.value)}>
                  {MATERIAL_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="label-text">HSN Code</label>
                <input type="text" className="input-field font-mono" value={form.hsnCode} onChange={(e) => setField('hsnCode', e.target.value)} />
              </div>
              <div>
                <label className="label-text">Unit</label>
                <select className="input-field" value={form.unit} onChange={(e) => setField('unit', e.target.value)}>
                  {MATERIAL_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
                </select>
              </div>
              {form.unit === 'Custom' && (
                <div>
                  <label className="label-text">Custom Unit Name</label>
                  <input type="text" className="input-field" value={form.customUnit} onChange={(e) => setField('customUnit', e.target.value)} placeholder="e.g. Truck, Dumper" />
                </div>
              )}
              <div>
                <label className="label-text">Default Purchase Rate (₹)</label>
                <input type="number" step="0.01" min="0" className="input-field" value={form.defaultPurchaseRate} onChange={(e) => setField('defaultPurchaseRate', Number(e.target.value))} />
              </div>
              <div>
                <label className="label-text">Default Selling Rate (₹)</label>
                <input type="number" step="0.01" min="0" className="input-field" value={form.defaultSellingRate} onChange={(e) => setField('defaultSellingRate', Number(e.target.value))} />
              </div>
              <div>
                <label className="label-text">Default GST Rate (%)</label>
                <select className="input-field" value={form.defaultGstRate} onChange={(e) => setField('defaultGstRate', Number(e.target.value))}>
                  {GST_RATES.map((g) => <option key={g} value={g}>{g}%</option>)}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="label-text">Description</label>
                <textarea rows={2} className="input-field" value={form.description} onChange={(e) => setField('description', e.target.value)} />
              </div>
              <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input type="checkbox" checked={Boolean(form.isActive)} onChange={(e) => setField('isActive', e.target.checked)} className="rounded" />
                Active
              </label>
            </>
          )}

          {entity === 'projects' && (
            <>
              <div>
                <label className="label-text">Project Name *</label>
                <input type="text" required className="input-field" value={form.projectName} onChange={(e) => setField('projectName', e.target.value)} />
              </div>
              <div>
                <label className="label-text">Company *</label>
                <select required className="input-field" value={form.company} onChange={(e) => setField('company', e.target.value)}>
                  <option value="">Select company...</option>
                  {companies.map((c) => <option key={c._id} value={c._id}>{c.companyName}</option>)}
                </select>
              </div>
              <div>
                <label className="label-text">Location</label>
                <input type="text" className="input-field" value={form.location} onChange={(e) => setField('location', e.target.value)} />
              </div>
              <div>
                <label className="label-text">Status</label>
                <select className="input-field" value={form.status} onChange={(e) => setField('status', e.target.value)}>
                  <option value="active">Active</option>
                  <option value="on_hold">On Hold</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>
              <div>
                <label className="label-text">Start Date</label>
                <input type="date" className="input-field" value={form.startDate} onChange={(e) => setField('startDate', e.target.value)} />
              </div>
              <div>
                <label className="label-text">End Date</label>
                <input type="date" className="input-field" value={form.endDate} onChange={(e) => setField('endDate', e.target.value)} />
              </div>
              <div className="sm:col-span-2">
                <label className="label-text">Site Address</label>
                <textarea rows={2} className="input-field" value={form.address} onChange={(e) => setField('address', e.target.value)} />
              </div>
              <div className="sm:col-span-2">
                <label className="label-text">Remarks</label>
                <input type="text" className="input-field" value={form.remarks} onChange={(e) => setField('remarks', e.target.value)} />
              </div>
            </>
          )}
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={deleting}
        title={`Delete ${cfg.singular}`}
        message={`Are you sure you want to delete "${deleteTarget?.companyName || deleteTarget?.supplierName || deleteTarget?.materialName || deleteTarget?.projectName}"? Records linked to transactions cannot be deleted.`}
        confirmText="Delete"
      />
    </div>
  );
}
