import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Trash2, Save, Loader2, ArrowLeft } from 'lucide-react';
import toast from 'react-hot-toast';
import { api, cachedGet, getApiError } from '../services/api';
import { todayISO, formatINR, MATERIAL_UNITS, GST_RATES } from '../utils/format';
import { previewLineCalc } from '../utils/calcPreview';
import { PageHeader } from '../components/UI';
import { SearchableSelect } from '../components/SearchableSelect';

const newItem = () => ({
  id: crypto.randomUUID(),
  material: '',
  quantity: '',
  unit: 'Ton',
  purchaseRate: 0,
  gstRate: 5,
  gstMode: 'exclusive',
  discountType: 'none',
  discountValue: 0,
  freightCharges: 0,
  otherCharges: 0,
});

export default function PurchaseEntryPage() {
  const navigate = useNavigate();
  const [suppliers, setSuppliers] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [projects, setProjects] = useState([]);
  const [submitting, setSubmitting] = useState(false);

  const [date, setDate] = useState(todayISO());
  const [supplier, setSupplier] = useState('');
  const [supplierChallanRef, setSupplierChallanRef] = useState('');
  const [project, setProject] = useState('');
  const [projectNameManual, setProjectNameManual] = useState('');
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [remarks, setRemarks] = useState('');
  const [items, setItems] = useState([newItem()]);

  useEffect(() => {
    Promise.all([
      cachedGet('/suppliers?all=true&active=true'),
      cachedGet('/materials?all=true&active=true'),
      cachedGet('/projects?all=true'),
    ])
      .then(([s, m, p]) => {
        setSuppliers(s.data.data || []);
        setMaterials(m.data.data || []);
        setProjects(p.data.data || []);
      })
      .catch((err) => toast.error(getApiError(err)));
  }, []);

  const updateItem = (id, patch) => setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));

  const totals = useMemo(() => {
    let taxable = 0, gst = 0, final = 0;
    const calcs = items.map((it) => {
      const c = previewLineCalc({
        quantity: it.quantity,
        rate: it.purchaseRate,
        gstRate: it.gstRate,
        gstMode: it.gstMode,
        discountType: it.discountType,
        discountValue: it.discountValue,
        transportCharges: it.freightCharges,
        otherCharges: it.otherCharges,
      });
      taxable += c.taxable;
      gst += c.gst;
      final += c.total;
      return c;
    });
    return { calcs, taxable, gst, final };
  }, [items]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!supplier) return toast.error('Please select a supplier.');
    setSubmitting(true);
    try {
      const res = await api.post('/purchases', {
        date,
        supplier,
        supplierChallanRef,
        project: project || null,
        projectNameManual,
        vehicleNumber: vehicleNumber.toUpperCase(),
        remarks,
        items: items.map(({ id, ...rest }) => ({
          ...rest,
          quantity: Number(rest.quantity || 0),
          purchaseRate: Number(rest.purchaseRate || 0),
          gstRate: Number(rest.gstRate || 0),
          discountValue: Number(rest.discountValue || 0),
          freightCharges: Number(rest.freightCharges || 0),
          otherCharges: Number(rest.otherCharges || 0),
        })),
      });
      toast.success(res.data?.message || 'Purchase entry created!');
      navigate('/purchases');
    } catch (err) {
      toast.error(getApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="New Independent Purchase Entry"
        subtitle="Record supplier material purchases that can later be linked to sales challans."
        actions={
          <button type="button" onClick={() => navigate('/purchases')} className="btn-secondary">
            <ArrowLeft className="w-4 h-4" /> Purchase Register
          </button>
        }
      />

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="card p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="label-text">Purchase Date *</label>
            <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} className="input-field" />
          </div>
          <div>
            <label className="label-text">Supplier *</label>
            <SearchableSelect
              placeholder="Select supplier..."
              value={supplier}
              onChange={setSupplier}
              options={suppliers.map((s) => ({ value: s._id, label: s.supplierName, sublabel: s.state }))}
            />
          </div>
          <div>
            <label className="label-text">Supplier Bill / Challan Ref</label>
            <input type="text" value={supplierChallanRef} onChange={(e) => setSupplierChallanRef(e.target.value)} className="input-field" placeholder="Optional external bill no" />
          </div>
          <div>
            <label className="label-text">Vehicle Number</label>
            <input type="text" value={vehicleNumber} onChange={(e) => setVehicleNumber(e.target.value.toUpperCase())} className="input-field uppercase font-mono" placeholder="GJ01AB1234" />
          </div>
          <div>
            <label className="label-text">Project (Optional)</label>
            <SearchableSelect
              allowClear
              placeholder="Select project..."
              value={project}
              onChange={setProject}
              options={projects.map((p) => ({ value: p._id, label: p.projectName }))}
            />
          </div>
          {!project && (
            <div>
              <label className="label-text">Manual Project Name</label>
              <input type="text" value={projectNameManual} onChange={(e) => setProjectNameManual(e.target.value)} className="input-field" />
            </div>
          )}
          <div className="sm:col-span-2">
            <label className="label-text">Remarks</label>
            <input type="text" value={remarks} onChange={(e) => setRemarks(e.target.value)} className="input-field" />
          </div>
        </div>

        <div className="card overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#0F2C59]">Purchase Items</h2>
            <button type="button" onClick={() => setItems((p) => [...p, newItem()])} className="btn-secondary text-xs py-1">
              <Plus className="w-3.5 h-3.5" /> Add Item
            </button>
          </div>
          <div className="p-4 space-y-3">
            {items.map((it, idx) => (
              <div key={it.id} className="p-3 rounded-lg border border-slate-200 bg-slate-50/40 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-9 gap-2.5 items-end">
                <div className="col-span-2">
                  <label className="label-text text-[10px]">Material *</label>
                  <SearchableSelect
                    placeholder="Select material..."
                    value={it.material}
                    onChange={(val) => {
                      const mat = materials.find((m) => String(m._id) === String(val));
                      updateItem(it.id, {
                        material: val,
                        unit: mat?.unit === 'Custom' ? mat.customUnit || 'Unit' : mat?.unit || 'Ton',
                        purchaseRate: mat?.defaultPurchaseRate || 0,
                        gstRate: mat?.defaultGstRate ?? 5,
                      });
                    }}
                    options={materials.map((m) => ({ value: m._id, label: m.materialName }))}
                  />
                </div>
                <div>
                  <label className="label-text text-[10px]">Qty *</label>
                  <input type="number" required step="0.0001" min="0.0001" value={it.quantity} onChange={(e) => updateItem(it.id, { quantity: e.target.value })} className="input-field py-1.5 text-xs" />
                </div>
                <div>
                  <label className="label-text text-[10px]">Unit</label>
                  <select value={it.unit} onChange={(e) => updateItem(it.id, { unit: e.target.value })} className="input-field py-1.5 text-xs">
                    {MATERIAL_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
                  </select>
                </div>
                <div>
                  <label className="label-text text-[10px]">Rate (₹) *</label>
                  <input type="number" required step="0.01" min="0" value={it.purchaseRate} onChange={(e) => updateItem(it.id, { purchaseRate: e.target.value })} className="input-field py-1.5 text-xs" />
                </div>
                <div>
                  <label className="label-text text-[10px]">GST % / Mode</label>
                  <div className="flex gap-1">
                    <select value={it.gstRate} onChange={(e) => updateItem(it.id, { gstRate: Number(e.target.value) })} className="input-field py-1.5 text-xs px-1">
                      {GST_RATES.map((g) => <option key={g} value={g}>{g}%</option>)}
                    </select>
                    <select value={it.gstMode} onChange={(e) => updateItem(it.id, { gstMode: e.target.value })} className="input-field py-1.5 text-[10px] px-1">
                      <option value="exclusive">Excl</option>
                      <option value="inclusive">Incl</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="label-text text-[10px]">Freight (₹)</label>
                  <input type="number" step="0.01" min="0" value={it.freightCharges} onChange={(e) => updateItem(it.id, { freightCharges: e.target.value })} className="input-field py-1.5 text-xs" />
                </div>
                <div>
                  <label className="label-text text-[10px]">Line Total</label>
                  <div className="px-2 py-1.5 bg-white border border-slate-200 rounded text-xs font-bold text-[#0F2C59] text-right tabular-nums">
                    {formatINR(totals.calcs[idx]?.total)}
                  </div>
                </div>
                <div className="flex justify-end">
                  {items.length > 1 && (
                    <button type="button" onClick={() => setItems((p) => p.filter((x) => x.id !== it.id))} className="p-2 text-red-500 hover:bg-red-50 rounded">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="card p-4 bg-[#0F2C59] text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex flex-wrap gap-6 text-xs">
            <div><div className="text-slate-300">Taxable</div><div className="text-base font-bold tabular-nums">{formatINR(totals.taxable)}</div></div>
            <div><div className="text-slate-300">GST</div><div className="text-base font-bold tabular-nums">{formatINR(totals.gst)}</div></div>
            <div><div className="text-slate-300">Final Purchase Total</div><div className="text-lg font-bold text-[#F26419] tabular-nums">{formatINR(totals.final)}</div></div>
          </div>
          <button type="submit" disabled={submitting} className="btn-primary px-6 py-2.5">
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Save Purchase Challan
          </button>
        </div>
      </form>
    </div>
  );
}
