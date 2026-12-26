import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Trash2, Link2, Save, Loader2, ArrowLeft, Info } from 'lucide-react';
import toast from 'react-hot-toast';
import { api, cachedGet, getApiError } from '../services/api';
import { todayISO, formatINR, MATERIAL_UNITS, GST_RATES } from '../utils/format';
import { previewLineCalc } from '../utils/calcPreview';
import { PageHeader } from '../components/UI';
import { SearchableSelect } from '../components/SearchableSelect';

const createEmptyItem = () => ({
  id: crypto.randomUUID(),
  purchaseLinkMode: 'new', // 'new' | 'existing' | 'none'
  supplier: '',
  material: '',
  linkedPurchaseItem: '',
  availablePurchaseItems: [],
  rateHint: '',

  purchaseQuantity: '',
  purchaseQtyEdited: false,
  purchaseUnit: 'Ton',
  purchaseRate: 0,
  purchaseGstRate: 5,
  purchaseGstCustom: false,
  purchaseGstMode: 'exclusive',
  purchaseDiscountType: 'none',
  purchaseDiscountValue: 0,

  salesQuantity: '',
  salesUnit: 'Ton',
  sellingRate: 0,
  salesGstRate: 5,
  salesGstCustom: false,
  salesGstMode: 'exclusive',
  salesDiscountType: 'none',
  salesDiscountValue: 0,
  transportCharges: 0,
  otherCharges: 0,
});

export default function SalesEntryPage() {
  const navigate = useNavigate();
  const [companies, setCompanies] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [projects, setProjects] = useState([]);
  const [loadingMasters, setLoadingMasters] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Header fields
  const [date, setDate] = useState(todayISO());
  const [company, setCompany] = useState('');
  const [project, setProject] = useState('');
  const [projectNameManual, setProjectNameManual] = useState('');
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [remarks, setRemarks] = useState('');

  const [items, setItems] = useState([createEmptyItem()]);

  useEffect(() => {
    Promise.all([
      cachedGet('/companies?all=true&active=true'),
      cachedGet('/suppliers?all=true&active=true'),
      cachedGet('/materials?all=true&active=true'),
      cachedGet('/projects?all=true'),
    ])
      .then(([cRes, sRes, mRes, pRes]) => {
        setCompanies(cRes.data.data || []);
        setSuppliers(sRes.data.data || []);
        setMaterials(mRes.data.data || []);
        setProjects(pRes.data.data || []);
      })
      .catch((err) => toast.error(getApiError(err, 'Failed to load master data.')))
      .finally(() => setLoadingMasters(false));
  }, []);

  const filteredProjects = useMemo(
    () => (company ? projects.filter((p) => String(p.company?._id || p.company) === String(company)) : projects),
    [projects, company]
  );

  const updateItem = (id, patch) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  };

  // Auto-fetch latest historical purchase rate when supplier or material changes
  const fetchRateSuggestion = async (itemId, supplierId, materialId) => {
    if (!materialId) return;
    try {
      const qs = new URLSearchParams({ materialId, ...(supplierId ? { supplierId } : {}) }).toString();
      const res = await api.get(`/sales/latest-rate?${qs}`);
      const d = res.data.data;
      setItems((prev) =>
        prev.map((it) => {
          if (it.id !== itemId) return it;
          return {
            ...it,
            purchaseRate: d.suggestedPurchaseRate ?? it.purchaseRate,
            purchaseGstRate: d.suggestedGstRate ?? it.purchaseGstRate,
            purchaseGstMode: d.suggestedGstMode || it.purchaseGstMode,
            purchaseUnit: d.suggestedUnit || it.purchaseUnit,
            salesUnit: d.suggestedUnit || it.salesUnit,
            sellingRate: it.sellingRate || d.defaultSellingRate || 0,
            salesGstRate: d.suggestedGstRate ?? it.salesGstRate,
            rateHint:
              d.source === 'historical_supplier_rate'
                ? `Latest rate from this supplier: ₹${d.suggestedPurchaseRate} (Avg: ₹${d.weightedAvgRate})`
                : `Material default rate: ₹${d.suggestedPurchaseRate}`,
          };
        })
      );
    } catch {
      // ignore suggestion failure
    }
  };

  const fetchAvailablePurchases = async (itemId, supplierId, materialId) => {
    if (!materialId) return;
    try {
      const qs = new URLSearchParams({ materialId, ...(supplierId ? { supplierId } : {}) }).toString();
      const res = await api.get(`/purchases/available-items?${qs}`);
      updateItem(itemId, { availablePurchaseItems: res.data.data || [] });
    } catch {
      updateItem(itemId, { availablePurchaseItems: [] });
    }
  };

  const calculated = useMemo(() => {
    let totalPurchase = 0;
    let totalSales = 0;
    let totalTaxableSales = 0;
    let totalTaxablePurchase = 0;
    let totalGstSales = 0;
    let totalMargin = 0;

    const perItem = items.map((it) => {
      const pQty = it.purchaseQtyEdited ? Number(it.purchaseQuantity || 0) : Number(it.salesQuantity || 0);
      const p = previewLineCalc({
        quantity: pQty,
        rate: it.purchaseRate,
        gstRate: it.purchaseGstRate,
        gstMode: it.purchaseGstMode,
        discountType: it.purchaseDiscountType,
        discountValue: it.purchaseDiscountValue,
      });
      const s = previewLineCalc({
        quantity: it.salesQuantity,
        rate: it.sellingRate,
        gstRate: it.salesGstRate,
        gstMode: it.salesGstMode,
        discountType: it.salesDiscountType,
        discountValue: it.salesDiscountValue,
        transportCharges: it.transportCharges,
        otherCharges: it.otherCharges,
      });
      const margin = Number((s.taxable - p.taxable).toFixed(2));
      totalPurchase += p.total;
      totalSales += s.total;
      totalTaxableSales += s.taxable;
      totalTaxablePurchase += p.taxable;
      totalGstSales += s.gst;
      totalMargin += margin;
      return { id: it.id, pQty, p, s, margin };
    });

    return {
      perItem,
      totalPurchase: Number(totalPurchase.toFixed(2)),
      totalSales: Number(totalSales.toFixed(2)),
      totalTaxableSales: Number(totalTaxableSales.toFixed(2)),
      totalTaxablePurchase: Number(totalTaxablePurchase.toFixed(2)),
      totalGstSales: Number(totalGstSales.toFixed(2)),
      totalMargin: Number(totalMargin.toFixed(2)),
    };
  }, [items]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!company) return toast.error('Please select a company.');
    if (!vehicleNumber.trim()) return toast.error('Vehicle number is mandatory.');

    const payload = {
      date,
      company,
      project: project || null,
      projectNameManual,
      vehicleNumber: vehicleNumber.trim().toUpperCase(),
      remarks,
      items: items.map((it) => ({
        purchaseLinkMode: it.purchaseLinkMode,
        supplier: it.supplier || null,
        material: it.material,
        linkedPurchaseItem: it.purchaseLinkMode === 'existing' ? it.linkedPurchaseItem || null : null,
        purchaseQuantity: it.purchaseQtyEdited ? Number(it.purchaseQuantity || 0) : Number(it.salesQuantity || 0),
        purchaseUnit: it.purchaseUnit,
        purchaseRate: Number(it.purchaseRate || 0),
        purchaseGstRate: Number(it.purchaseGstRate || 0),
        purchaseGstMode: it.purchaseGstMode,
        purchaseDiscountType: it.purchaseDiscountType,
        purchaseDiscountValue: Number(it.purchaseDiscountValue || 0),
        salesQuantity: Number(it.salesQuantity || 0),
        salesUnit: it.salesUnit,
        sellingRate: Number(it.sellingRate || 0),
        salesGstRate: Number(it.salesGstRate || 0),
        salesGstMode: it.salesGstMode,
        salesDiscountType: it.salesDiscountType,
        salesDiscountValue: Number(it.salesDiscountValue || 0),
        transportCharges: Number(it.transportCharges || 0),
        otherCharges: Number(it.otherCharges || 0),
      })),
    };

    setSubmitting(true);
    try {
      const res = await api.post('/sales', payload);
      toast.success(res.data?.message || 'Sales challan saved!');
      navigate('/sales');
    } catch (err) {
      toast.error(getApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="New Sales Entry (Daily Supply Challan)"
        subtitle="Record material supply with automatic supplier-linked purchase creation, separate rates, GST, and margins."
        actions={
          <button type="button" onClick={() => navigate('/sales')} className="btn-secondary">
            <ArrowLeft className="w-4 h-4" />
            Sales Register
          </button>
        }
      />

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Challan Header Details */}
        <div className="card p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-[#0F2C59] uppercase tracking-wide">Main Challan Details</h2>
            <span className="text-[11px] font-medium bg-blue-50 text-[#0F2C59] px-2.5 py-1 rounded-full">
              Challan No: Auto-generated on save
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="label-text">Challan Date *</label>
              <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} className="input-field" />
            </div>

            <div>
              <label className="label-text">Company (Buyer) *</label>
              <SearchableSelect
                disabled={loadingMasters}
                placeholder="Search company..."
                value={company}
                onChange={(val) => {
                  setCompany(val);
                  setProject('');
                }}
                options={companies.map((c) => ({ value: c._id, label: c.companyName, sublabel: `${c.state}${c.gstin ? ` • ${c.gstin}` : ''}` }))}
              />
            </div>

            <div>
              <label className="label-text">Project (Select or Manual)</label>
              <SearchableSelect
                allowClear
                placeholder="Select project..."
                value={project}
                onChange={(val) => setProject(val)}
                options={filteredProjects.map((p) => ({ value: p._id, label: p.projectName, sublabel: p.location }))}
              />
              {!project && (
                <input
                  type="text"
                  value={projectNameManual}
                  onChange={(e) => setProjectNameManual(e.target.value)}
                  placeholder="Or type project name manually"
                  className="input-field mt-1.5 text-xs"
                />
              )}
            </div>

            <div>
              <label className="label-text">Vehicle Number *</label>
              <input
                type="text"
                required
                value={vehicleNumber}
                onChange={(e) => setVehicleNumber(e.target.value.toUpperCase())}
                placeholder="e.g. GJ01AB1234"
                className="input-field uppercase font-mono"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-4">
              <label className="label-text">Remarks</label>
              <input type="text" value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Optional delivery notes, driver name, royalty slip no..." className="input-field" />
            </div>
          </div>
        </div>

        {/* Material Line Items */}
        <div className="space-y-4">
          {items.map((item, idx) => {
            const c = calculated.perItem[idx];
            return (
              <div key={item.id} className="card overflow-hidden border-l-4 border-l-[#0F2C59]">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-[#0F2C59] text-white text-xs font-bold flex items-center justify-center">
                      {idx + 1}
                    </span>
                    <span className="text-sm font-bold text-[#0F172A]">Material Item</span>
                    {item.rateHint && (
                      <span className="hidden md:inline-flex items-center gap-1 text-[11px] bg-amber-50 text-amber-800 border border-amber-200 px-2 py-0.5 rounded-full">
                        <Info className="w-3 h-3" /> {item.rateHint}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="flex items-center gap-1.5 text-xs">
                      <Link2 className="w-3.5 h-3.5 text-[#F26419]" />
                      <select
                        value={item.purchaseLinkMode}
                        onChange={(e) => {
                          const mode = e.target.value;
                          updateItem(item.id, { purchaseLinkMode: mode, linkedPurchaseItem: '' });
                          if (mode === 'existing') fetchAvailablePurchases(item.id, item.supplier, item.material);
                        }}
                        className="text-xs border border-slate-300 rounded px-2 py-1 bg-white font-medium"
                      >
                        <option value="new">Create New Linked Purchase</option>
                        <option value="existing">Link to Existing Purchase</option>
                        <option value="none">Save Without Linked Purchase</option>
                      </select>
                    </div>
                    {items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setItems((prev) => prev.filter((x) => x.id !== item.id))}
                        className="p-1 text-red-500 hover:bg-red-50 rounded"
                        title="Remove item"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="p-4 space-y-4">
                  {/* Row 1: Supplier & Material */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    <div>
                      <label className="label-text">
                        Supplier {item.purchaseLinkMode === 'new' ? '*' : '(Optional)'}
                      </label>
                      <SearchableSelect
                        allowClear
                        placeholder="Select supplier..."
                        value={item.supplier}
                        onChange={(val) => {
                          updateItem(item.id, { supplier: val });
                          if (item.material) {
                            fetchRateSuggestion(item.id, val, item.material);
                            if (item.purchaseLinkMode === 'existing') fetchAvailablePurchases(item.id, val, item.material);
                          }
                        }}
                        options={suppliers.map((s) => ({ value: s._id, label: s.supplierName, sublabel: s.state }))}
                      />
                    </div>
                    <div>
                      <label className="label-text">Material *</label>
                      <SearchableSelect
                        placeholder="Select material..."
                        value={item.material}
                        onChange={(val) => {
                          const mat = materials.find((m) => String(m._id) === String(val));
                          const unit = mat?.unit === 'Custom' ? mat.customUnit || 'Unit' : mat?.unit || 'Ton';
                          updateItem(item.id, {
                            material: val,
                            salesUnit: unit,
                            purchaseUnit: unit,
                            sellingRate: mat?.defaultSellingRate || 0,
                            salesGstRate: mat?.defaultGstRate ?? 5,
                          });
                          fetchRateSuggestion(item.id, item.supplier, val);
                          if (item.purchaseLinkMode === 'existing') fetchAvailablePurchases(item.id, item.supplier, val);
                        }}
                        options={materials.map((m) => ({ value: m._id, label: m.materialName, sublabel: `${m.category} • ${m.unit}` }))}
                      />
                    </div>

                    {item.purchaseLinkMode === 'existing' && (
                      <div>
                        <label className="label-text">Select Existing Purchase *</label>
                        <select
                          required
                          value={item.linkedPurchaseItem}
                          onChange={(e) => {
                            const found = item.availablePurchaseItems.find((a) => String(a._id) === e.target.value);
                            updateItem(item.id, {
                              linkedPurchaseItem: e.target.value,
                              ...(found ? { purchaseRate: found.purchaseRate, purchaseGstRate: found.gstRate, purchaseGstMode: found.gstMode, supplier: found.supplier?._id || item.supplier } : {}),
                            });
                          }}
                          className="input-field text-xs"
                        >
                          <option value="">Choose purchase challan...</option>
                          {item.availablePurchaseItems.map((ap) => (
                            <option key={ap._id} value={ap._id}>
                              {ap.purchaseChallan?.challanNumber} • {ap.supplier?.supplierName} • Rem: {ap.remainingQty} {ap.unit} @ ₹{ap.purchaseRate}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  {/* Dual Side Grid: Purchase vs Sales */}
                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                    {/* PURCHASE SIDE */}
                    <div className={`p-3.5 rounded-lg border ${item.purchaseLinkMode === 'none' ? 'bg-slate-50 border-slate-200 opacity-75' : 'bg-orange-50/40 border-orange-200'}`}>
                      <div className="flex items-center justify-between mb-2.5">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-[#F26419]">
                          Purchase Side {item.purchaseLinkMode === 'none' ? '(Cost Estimate Only)' : '(Auto-Linked)'}
                        </span>
                        <span className="text-xs font-bold text-[#0F172A] tabular-nums">
                          Total: {formatINR(c.p.total)}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                        <div>
                          <label className="label-text text-[10px]">Buy Qty</label>
                          <input
                            type="number" step="0.0001" min="0"
                            value={item.purchaseQtyEdited ? item.purchaseQuantity : item.salesQuantity}
                            onChange={(e) => updateItem(item.id, { purchaseQuantity: e.target.value, purchaseQtyEdited: true })}
                            className="input-field py-1.5 text-xs"
                          />
                        </div>
                        <div>
                          <label className="label-text text-[10px]">Unit</label>
                          <select value={item.purchaseUnit} onChange={(e) => updateItem(item.id, { purchaseUnit: e.target.value })} className="input-field py-1.5 text-xs">
                            {MATERIAL_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
                          </select>
                        </div>
                        <div>
                          <label className="label-text text-[10px]">Buy Rate (₹)</label>
                          <input
                            type="number" step="0.01" min="0"
                            value={item.purchaseRate}
                            onChange={(e) => updateItem(item.id, { purchaseRate: e.target.value })}
                            className="input-field py-1.5 text-xs"
                          />
                        </div>
                        <div>
                          <label className="label-text text-[10px]">GST %</label>
                          <select
                            value={item.purchaseGstCustom ? 'custom' : item.purchaseGstRate}
                            onChange={(e) => {
                              if (e.target.value === 'custom') updateItem(item.id, { purchaseGstCustom: true });
                              else updateItem(item.id, { purchaseGstCustom: false, purchaseGstRate: Number(e.target.value) });
                            }}
                            className="input-field py-1.5 text-xs"
                          >
                            {GST_RATES.map((g) => <option key={g} value={g}>{g}%</option>)}
                            <option value="custom">Custom</option>
                          </select>
                          {item.purchaseGstCustom && (
                            <input type="number" step="0.01" min="0" max="100" value={item.purchaseGstRate} onChange={(e) => updateItem(item.id, { purchaseGstRate: Number(e.target.value) })} className="input-field py-1 text-xs mt-1" />
                          )}
                        </div>
                        <div>
                          <label className="label-text text-[10px]">GST Mode</label>
                          <select value={item.purchaseGstMode} onChange={(e) => updateItem(item.id, { purchaseGstMode: e.target.value })} className="input-field py-1.5 text-xs">
                            <option value="exclusive">Exclusive</option>
                            <option value="inclusive">Inclusive</option>
                          </select>
                        </div>
                        <div>
                          <label className="label-text text-[10px]">Discount</label>
                          <div className="flex gap-1">
                            <select value={item.purchaseDiscountType} onChange={(e) => updateItem(item.id, { purchaseDiscountType: e.target.value })} className="input-field py-1.5 text-[10px] w-14 px-1">
                              <option value="none">-</option>
                              <option value="fixed">₹</option>
                              <option value="percentage">%</option>
                            </select>
                            <input type="number" step="0.01" min="0" disabled={item.purchaseDiscountType === 'none'} value={item.purchaseDiscountValue} onChange={(e) => updateItem(item.id, { purchaseDiscountValue: e.target.value })} className="input-field py-1.5 text-xs min-w-0" />
                          </div>
                        </div>
                      </div>
                      <div className="flex justify-between text-[11px] text-slate-600 mt-2 pt-2 border-t border-orange-200/70">
                        <span>Taxable: {formatINR(c.p.taxable)}</span>
                        <span>GST: {formatINR(c.p.gst)}</span>
                      </div>
                    </div>

                    {/* SALES SIDE */}
                    <div className="p-3.5 rounded-lg border bg-blue-50/40 border-blue-200">
                      <div className="flex items-center justify-between mb-2.5">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-[#0F2C59]">
                          Sales Side (Bill to Company)
                        </span>
                        <span className="text-xs font-bold text-[#0F2C59] tabular-nums">
                          Total: {formatINR(c.s.total)}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                        <div>
                          <label className="label-text text-[10px]">Sale Qty *</label>
                          <input
                            type="number" required step="0.0001" min="0.0001"
                            value={item.salesQuantity}
                            onChange={(e) => updateItem(item.id, { salesQuantity: e.target.value })}
                            className="input-field py-1.5 text-xs"
                          />
                        </div>
                        <div>
                          <label className="label-text text-[10px]">Unit</label>
                          <select value={item.salesUnit} onChange={(e) => updateItem(item.id, { salesUnit: e.target.value })} className="input-field py-1.5 text-xs">
                            {MATERIAL_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
                          </select>
                        </div>
                        <div>
                          <label className="label-text text-[10px]">Selling Rate (₹) *</label>
                          <input
                            type="number" required step="0.01" min="0"
                            value={item.sellingRate}
                            onChange={(e) => updateItem(item.id, { sellingRate: e.target.value })}
                            className="input-field py-1.5 text-xs"
                          />
                        </div>
                        <div>
                          <label className="label-text text-[10px]">GST %</label>
                          <select
                            value={item.salesGstCustom ? 'custom' : item.salesGstRate}
                            onChange={(e) => {
                              if (e.target.value === 'custom') updateItem(item.id, { salesGstCustom: true });
                              else updateItem(item.id, { salesGstCustom: false, salesGstRate: Number(e.target.value) });
                            }}
                            className="input-field py-1.5 text-xs"
                          >
                            {GST_RATES.map((g) => <option key={g} value={g}>{g}%</option>)}
                            <option value="custom">Custom</option>
                          </select>
                          {item.salesGstCustom && (
                            <input type="number" step="0.01" min="0" max="100" value={item.salesGstRate} onChange={(e) => updateItem(item.id, { salesGstRate: Number(e.target.value) })} className="input-field py-1 text-xs mt-1" />
                          )}
                        </div>
                        <div>
                          <label className="label-text text-[10px]">GST Mode</label>
                          <select value={item.salesGstMode} onChange={(e) => updateItem(item.id, { salesGstMode: e.target.value })} className="input-field py-1.5 text-xs">
                            <option value="exclusive">Exclusive</option>
                            <option value="inclusive">Inclusive</option>
                          </select>
                        </div>
                        <div>
                          <label className="label-text text-[10px]">Discount</label>
                          <div className="flex gap-1">
                            <select value={item.salesDiscountType} onChange={(e) => updateItem(item.id, { salesDiscountType: e.target.value })} className="input-field py-1.5 text-[10px] w-14 px-1">
                              <option value="none">-</option>
                              <option value="fixed">₹</option>
                              <option value="percentage">%</option>
                            </select>
                            <input type="number" step="0.01" min="0" disabled={item.salesDiscountType === 'none'} value={item.salesDiscountValue} onChange={(e) => updateItem(item.id, { salesDiscountValue: e.target.value })} className="input-field py-1.5 text-xs min-w-0" />
                          </div>
                        </div>
                        <div>
                          <label className="label-text text-[10px]">Transport (₹)</label>
                          <input type="number" step="0.01" min="0" value={item.transportCharges} onChange={(e) => updateItem(item.id, { transportCharges: e.target.value })} className="input-field py-1.5 text-xs" />
                        </div>
                        <div>
                          <label className="label-text text-[10px]">Other Charges (₹)</label>
                          <input type="number" step="0.01" min="0" value={item.otherCharges} onChange={(e) => updateItem(item.id, { otherCharges: e.target.value })} className="input-field py-1.5 text-xs" />
                        </div>
                        <div className="flex flex-col justify-end">
                          <div className={`px-2 py-1.5 rounded text-xs font-bold text-center tabular-nums ${c.margin >= 0 ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-700'}`}>
                            Margin: {formatINR(c.margin)}
                          </div>
                        </div>
                      </div>
                      <div className="flex justify-between text-[11px] text-slate-600 mt-2 pt-2 border-t border-blue-200/70">
                        <span>Taxable: {formatINR(c.s.taxable)}</span>
                        <span>GST: {formatINR(c.s.gst)}</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}

          <button
            type="button"
            onClick={() => setItems((prev) => [...prev, createEmptyItem()])}
            className="btn-secondary w-full border-dashed border-2 py-2.5"
          >
            <Plus className="w-4 h-4" />
            Add Another Material Item to Challan
          </button>
        </div>

        {/* Sticky Totals Footer */}
        <div className="card p-4 bg-[#0F2C59] text-white flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
            <div>
              <div className="text-slate-300">Linked Purchase Total</div>
              <div className="text-base font-bold tabular-nums">{formatINR(calculated.totalPurchase)}</div>
            </div>
            <div>
              <div className="text-slate-300">Sales Taxable + GST</div>
              <div className="text-base font-bold tabular-nums">{formatINR(calculated.totalTaxableSales)} <span className="text-xs font-normal text-slate-300">+{formatINR(calculated.totalGstSales)}</span></div>
            </div>
            <div>
              <div className="text-slate-300">Grand Sales Total</div>
              <div className="text-lg font-bold text-[#F26419] tabular-nums">{formatINR(calculated.totalSales)}</div>
            </div>
            <div>
              <div className="text-slate-300">Est. Gross Margin</div>
              <div className={`text-base font-bold tabular-nums ${calculated.totalMargin >= 0 ? 'text-emerald-300' : 'text-red-300'}`}>
                {formatINR(calculated.totalMargin)}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button type="button" onClick={() => navigate('/sales')} className="btn-secondary bg-white/10 border-white/20 text-white hover:bg-white/20">
              Cancel
            </button>
            <button type="submit" disabled={submitting} className="btn-primary px-6 py-2.5">
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              Save Sales Challan
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
