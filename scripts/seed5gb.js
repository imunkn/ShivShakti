import dotenv from 'dotenv';
import mongoose from 'mongoose';
import {
  Company,
  Supplier,
  Material,
  Project,
  SalesChallan,
  SalesChallanItem,
  PurchaseChallan,
  PurchaseChallanItem,
  Payment,
  PaymentAllocation,
  AuditLog,
  GstConfiguration,
} from '../server/models/index.js';

dotenv.config();

const TARGET_GB = Number(process.env.SEED_TARGET_GB) || 5;
const TARGET_DATA_MB = TARGET_GB * 1024;
const TARGET_DATA_BYTES = TARGET_DATA_MB * 1024 * 1024;

const STATES = ['Gujarat', 'Maharashtra', 'Rajasthan', 'Madhya Pradesh'];
const VEHICLES = ['GJ01AB1234', 'GJ05CD5678', 'GJ18EF9012', 'GJ03GH3456', 'GJ27JK7890', 'MH04LM2345', 'RJ14NP6789'];
const MODES = ['bank_transfer', 'upi', 'cash', 'cheque'];

function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}
function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}
function randDate(daysBack = 365) {
  const d = new Date();
  d.setDate(d.getDate() - randInt(0, daysBack));
  d.setHours(randInt(8, 19), randInt(0, 59), 0, 0);
  return d;
}

async function getDbStats() {
  const stats = await mongoose.connection.db.stats();
  return {
    objects: stats.objects,
    dataSize: stats.dataSize,
    storageSize: stats.storageSize,
    indexSize: stats.indexSize,
    dataMB: (stats.dataSize / 1048576).toFixed(2),
    storageMB: (stats.storageSize / 1048576).toFixed(2),
    indexMB: (stats.indexSize / 1048576).toFixed(2),
  };
}

async function main() {
  if (!process.env.MONGODB_URI) {
    throw new Error('MONGODB_URI is required in .env');
  }

  await mongoose.connect(process.env.MONGODB_URI, { maxPoolSize: 15 });
  console.log('Connected to MongoDB Atlas.');

  const initial = await getDbStats();
  console.log('Initial DB stats:', initial);

  if (initial.dataSize >= TARGET_DATA_BYTES) {
    console.log(`Database already at ${initial.dataMB} MB (>= ${TARGET_DATA_MB} MB / ${TARGET_GB} GB).`);
    await mongoose.disconnect();
    return;
  }

  await GstConfiguration.findOneAndUpdate(
    { singletonKey: 'default' },
    { $setOnInsert: { singletonKey: 'default', businessName: 'SHIVSHAKTI ENTERPRISE', state: 'Gujarat' } },
    { upsert: true }
  );

  let companies = await Company.find().lean();
  if (companies.length < 50) {
    const toCreate = [];
    for (let i = companies.length + 1; i <= 50; i++) {
      const state = pick(STATES);
      toCreate.push({
        companyName: `InfraBuild & Co ${i}`,
        contactPerson: `Manager ${i}`,
        mobile: `98${String(10000000 + i).slice(0, 8)}`,
        email: `accounts${i}@infrabuild.example.com`,
        gstin: `24AABCI${String(1000 + i)}A1Z5`,
        billingAddress: `Plot ${i}, GIDC Industrial Estate, ${state}`,
        state,
        paymentTerms: 'Monthly Credit',
        creditPeriod: pick([15, 30, 45]),
        openingBalance: randInt(0, 50000),
        isActive: true,
      });
    }
    await Company.insertMany(toCreate, { ordered: false });
    companies = await Company.find().lean();
  }

  let suppliers = await Supplier.find().lean();
  if (suppliers.length < 30) {
    const toCreate = [];
    for (let i = suppliers.length + 1; i <= 30; i++) {
      const state = pick(STATES);
      toCreate.push({
        supplierName: `Shree Quarry & Minerals ${i}`,
        contactPerson: `Supplier Lead ${i}`,
        mobile: `97${String(20000000 + i).slice(0, 8)}`,
        email: `dispatch${i}@quarry.example.com`,
        gstin: `24AABCS${String(2000 + i)}B1Z2`,
        address: `Survey No ${i * 10}, Quarry Zone, ${state}`,
        state,
        paymentTerms: 'Credit',
        creditPeriod: pick([15, 30]),
        openingBalance: randInt(0, 30000),
        isActive: true,
      });
    }
    await Supplier.insertMany(toCreate, { ordered: false });
    suppliers = await Supplier.find().lean();
  }

  let materials = await Material.find().lean();
  if (materials.length === 0) {
    materials = await Material.insertMany([
      { materialName: 'Sand (Reti)', category: 'Sand', unit: 'Ton', hsnCode: '2505', defaultPurchaseRate: 1200, defaultSellingRate: 1500, defaultGstRate: 5 },
      { materialName: 'Kapchi (Aggregate 20mm)', category: 'Aggregate', unit: 'Ton', hsnCode: '2517', defaultPurchaseRate: 900, defaultSellingRate: 1150, defaultGstRate: 5 },
      { materialName: 'Stone Chips', category: 'Aggregate', unit: 'Ton', hsnCode: '2517', defaultPurchaseRate: 850, defaultSellingRate: 1100, defaultGstRate: 5 },
      { materialName: 'Steel Rods (Saliya)', category: 'Steel', unit: 'Ton', hsnCode: '7214', defaultPurchaseRate: 54000, defaultSellingRate: 58500, defaultGstRate: 18 },
      { materialName: 'Cement (OPC 53 Grade)', category: 'Cement', unit: 'Bag', hsnCode: '2523', defaultPurchaseRate: 340, defaultSellingRate: 390, defaultGstRate: 28 },
    ]);
  }

  let projects = await Project.find().lean();
  if (projects.length < 100) {
    const toCreate = [];
    for (let i = projects.length + 1; i <= 100; i++) {
      const comp = pick(companies);
      toCreate.push({
        projectName: `Site Phase ${i} - Highway/Tower`,
        company: comp._id,
        location: comp.state,
        status: 'active',
      });
    }
    await Project.insertMany(toCreate, { ordered: false });
    projects = await Project.find().lean();
  }

  const runTag = Date.now().toString(36).toUpperCase();

  // Seed up to 20,000 realistic linked sales/purchase/payment transactions
  const existingSales = await SalesChallan.countDocuments();
  const targetTxns = 20000;
  if (existingSales < targetTxns) {
    const toMake = targetTxns - existingSales;
    const batchSize = 500;
    console.log(`Seeding ${toMake} linked sales & purchase challans...`);

    for (let offset = 0; offset < toMake; offset += batchSize) {
      const count = Math.min(batchSize, toMake - offset);
      const scDocs = [];
      const sciDocs = [];
      const pcDocs = [];
      const pciDocs = [];
      const payDocs = [];
      const allocDocs = [];

      for (let j = 0; j < count; j++) {
        const seq = existingSales + offset + j + 1;
        const dt = randDate(365);
        const comp = pick(companies);
        const sup = pick(suppliers);
        const mat = pick(materials);
        const proj = pick(projects);
        const veh = pick(VEHICLES);
        const qty = randInt(10, 45);
        const buyRate = mat.defaultPurchaseRate || 1000;
        const sellRate = mat.defaultSellingRate || 1300;
        const gstRate = mat.defaultGstRate ?? 5;

        const buyTaxable = Number((qty * buyRate).toFixed(2));
        const buyGst = Number((buyTaxable * (gstRate / 100)).toFixed(2));
        const buyTotal = Number((buyTaxable + buyGst).toFixed(2));

        const sellTaxable = Number((qty * sellRate).toFixed(2));
        const sellGst = Number((sellTaxable * (gstRate / 100)).toFixed(2));
        const sellTotal = Number((sellTaxable + sellGst).toFixed(2));
        const margin = Number((sellTaxable - buyTaxable).toFixed(2));

        const scId = new mongoose.Types.ObjectId();
        const sciId = new mongoose.Types.ObjectId();
        const pcId = new mongoose.Types.ObjectId();
        const pciId = new mongoose.Types.ObjectId();
        const isPaid = seq % 3 === 0;
        const paidAmt = isPaid ? sellTotal : 0;

        scDocs.push({
          _id: scId,
          challanNumber: `SC/26-27/${runTag}-${String(seq).padStart(6, '0')}`,
          date: dt,
          company: comp._id,
          project: proj._id,
          vehicleNumber: veh,
          taxType: 'CGST_SGST',
          grossAmount: sellTaxable,
          discountAmount: 0,
          taxableAmount: sellTaxable,
          gstAmount: sellGst,
          cgstAmount: Number((sellGst / 2).toFixed(2)),
          sgstAmount: Number((sellGst / 2).toFixed(2)),
          igstAmount: 0,
          finalAmount: sellTotal,
          totalPurchaseTaxable: buyTaxable,
          totalPurchaseAmount: buyTotal,
          grossMargin: margin,
          netContribution: margin,
          itemCount: 1,
          totalQuantity: qty,
          suppliers: [sup._id],
          materials: [mat._id],
          linkedPurchaseChallans: [pcId],
          billingStatus: 'unbilled',
          paidAmount: paidAmt,
          outstandingAmount: Number((sellTotal - paidAmt).toFixed(2)),
          paymentStatus: isPaid ? 'paid' : 'unpaid',
          status: 'active',
          remarks: `Bulk supply dispatch #${seq} to ${proj.projectName}`,
        });

        sciDocs.push({
          _id: sciId,
          salesChallan: scId,
          date: dt,
          company: comp._id,
          project: proj._id,
          vehicleNumber: veh,
          supplier: sup._id,
          material: mat._id,
          purchaseQuantity: qty,
          purchaseUnit: mat.unit,
          purchaseRate: buyRate,
          purchaseGstRate: gstRate,
          purchaseTaxableAmount: buyTaxable,
          purchaseGstAmount: buyGst,
          purchaseTotal: buyTotal,
          salesQuantity: qty,
          salesUnit: mat.unit,
          sellingRate: sellRate,
          salesGstRate: gstRate,
          salesTaxableAmount: sellTaxable,
          salesGstAmount: sellGst,
          salesTotal: sellTotal,
          grossMargin: margin,
          netContribution: margin,
          marginPercent: sellTaxable > 0 ? Number(((margin / sellTaxable) * 100).toFixed(2)) : 0,
          purchaseLinkMode: 'new',
          linkedPurchaseChallan: pcId,
          linkedPurchaseItem: pciId,
          status: 'active',
        });

        pcDocs.push({
          _id: pcId,
          challanNumber: `PC/26-27/${runTag}-${String(seq).padStart(6, '0')}`,
          date: dt,
          supplier: sup._id,
          project: proj._id,
          vehicleNumber: veh,
          taxType: 'CGST_SGST',
          sourceType: 'linked_sales',
          linkedSalesChallans: [scId],
          linkedCompanies: [comp._id],
          grossAmount: buyTaxable,
          taxableAmount: buyTaxable,
          gstAmount: buyGst,
          cgstAmount: Number((buyGst / 2).toFixed(2)),
          sgstAmount: Number((buyGst / 2).toFixed(2)),
          finalAmount: buyTotal,
          itemCount: 1,
          totalQuantity: qty,
          materials: [mat._id],
          paidAmount: 0,
          outstandingAmount: buyTotal,
          paymentStatus: 'unpaid',
          status: 'active',
          remarks: `Auto-linked from SC #${seq}`,
        });

        pciDocs.push({
          _id: pciId,
          purchaseChallan: pcId,
          date: dt,
          supplier: sup._id,
          material: mat._id,
          project: proj._id,
          vehicleNumber: veh,
          quantity: qty,
          allocatedQuantity: qty,
          unit: mat.unit,
          purchaseRate: buyRate,
          gstRate,
          taxableAmount: buyTaxable,
          gstAmount: buyGst,
          finalAmount: buyTotal,
          sourceType: 'linked_sales',
          status: 'active',
        });

        if (isPaid) {
          const payId = new mongoose.Types.ObjectId();
          payDocs.push({
            _id: payId,
            paymentNumber: `RCP/26-27/${runTag}-${String(seq).padStart(6, '0')}`,
            direction: 'receive',
            partyType: 'company',
            company: comp._id,
            date: dt,
            amount: sellTotal,
            allocatedAmount: sellTotal,
            unallocatedAmount: 0,
            mode: pick(MODES),
            referenceNumber: `UTR${runTag}${seq}`,
            status: 'active',
          });
          allocDocs.push({
            payment: payId,
            direction: 'receive',
            targetType: 'sales_challan',
            salesChallan: scId,
            amount: sellTotal,
            date: dt,
            status: 'active',
          });
        }
      }

      await Promise.all([
        SalesChallan.collection.insertMany(scDocs, { ordered: false }),
        SalesChallanItem.collection.insertMany(sciDocs, { ordered: false }),
        PurchaseChallan.collection.insertMany(pcDocs, { ordered: false }),
        PurchaseChallanItem.collection.insertMany(pciDocs, { ordered: false }),
        payDocs.length ? Payment.collection.insertMany(payDocs, { ordered: false }) : Promise.resolve(),
        allocDocs.length ? PaymentAllocation.collection.insertMany(allocDocs, { ordered: false }) : Promise.resolve(),
      ]);

      const st = await getDbStats();
      console.log(`Txns progress: ${offset + count}/${toMake} | dataSize: ${st.dataMB} MB / ${TARGET_DATA_MB} MB`);
      if (st.dataSize >= TARGET_DATA_BYTES) break;
    }
  }

  // Scale AuditLog archival snapshots up to 5 GB (5,120 MB) using concurrent 400-doc batches
  let current = await getDbStats();
  if (current.dataSize < TARGET_DATA_BYTES) {
    console.log(`Scaling AuditLog snapshot archive from ${current.dataMB} MB to ${TARGET_DATA_MB} MB (${TARGET_GB} GB)...`);
    const snapshotLine = (idx) => ({
      lineNo: idx,
      material: pick(materials).materialName,
      vehicle: pick(VEHICLES),
      qty: randInt(10, 50),
      rate: randInt(800, 2000),
      taxable: randInt(10000, 80000),
      gst: randInt(500, 4000),
      notes: 'SHIVSHAKTI ENTERPRISE historical dispatch & reconciliation ledger snapshot entry verified for GST compliance.',
    });

    const basePayload = Array.from({ length: 85 }, (_, i) => snapshotLine(i + 1));
    const batchDocs = 400;
    let batchNum = 0;

    const buildBatch = (bNum) => {
      const docs = [];
      const now = new Date();
      for (let k = 0; k < batchDocs; k++) {
        docs.push({
          userName: 'System Archive',
          action: 'create',
          entityType: 'LedgerSnapshot',
          entityId: `${runTag}-${bNum}-${k}`,
          entityRef: `SNAP-${bNum}-${k}`,
          summary: `Historical dispatch & GST reconciliation snapshot batch ${bNum} record ${k}`,
          metadata: {
            batch: bNum,
            record: k,
            company: pick(companies).companyName,
            supplier: pick(suppliers).supplierName,
            entries: basePayload,
          },
          ipAddress: '127.0.0.1',
          createdAt: now,
          updatedAt: now,
        });
      }
      return docs;
    };

    while (current.dataSize < TARGET_DATA_BYTES) {
      const b1 = ++batchNum;
      const b2 = ++batchNum;
      await Promise.all([
        AuditLog.collection.insertMany(buildBatch(b1), { ordered: false }),
        AuditLog.collection.insertMany(buildBatch(b2), { ordered: false }),
      ]);
      current = await getDbStats();
      if (batchNum % 10 === 0 || current.dataSize >= TARGET_DATA_BYTES) {
        console.log(
          `Batch ${batchNum} | objects: ${current.objects} | dataSize: ${current.dataMB} MB / ${TARGET_DATA_MB} MB | storageSize: ${current.storageMB} MB | indexSize: ${current.indexMB} MB`
        );
      }
    }
  }

  const finalStats = await getDbStats();
  console.log('FINAL 5GB DB STATS:', finalStats);
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error('Seed 5GB error:', err.message);
  try {
    const st = await getDbStats();
    console.error('Stats at stop:', st);
  } catch {
    // ignore
  }
  process.exit(1);
});
