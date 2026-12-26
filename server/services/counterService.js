import { Counter, GstConfiguration } from '../models/index.js';
import { getFinancialYear } from './calculationEngine.js';

const DEFAULT_PREFIXES = {
  sales_challan: 'SC',
  purchase_challan: 'PC',
  sales_invoice: 'INV',
  payment_receive: 'RCP',
  payment_made: 'PAY',
  expense: 'EXP',
};

export async function getNextSequenceNumber(type, dateInput = new Date(), session = null) {
  const config = await GstConfiguration.findOne({ singletonKey: 'default' }).session(session || null).lean();
  const fyStartMonth = config?.financialYearStartMonth || 4;
  const fy = getFinancialYear(dateInput, fyStartMonth);

  const prefixMap = {
    sales_challan: config?.numbering?.salesChallanPrefix || DEFAULT_PREFIXES.sales_challan,
    purchase_challan: config?.numbering?.purchaseChallanPrefix || DEFAULT_PREFIXES.purchase_challan,
    sales_invoice: config?.numbering?.invoicePrefix || DEFAULT_PREFIXES.sales_invoice,
    payment_receive: config?.numbering?.receiptPrefix || DEFAULT_PREFIXES.payment_receive,
    payment_made: config?.numbering?.paymentPrefix || DEFAULT_PREFIXES.payment_made,
    expense: 'EXP',
  };

  const prefix = prefixMap[type] || 'DOC';
  const counterKey = `${type}:${fy}`;

  const counter = await Counter.findOneAndUpdate(
    { key: counterKey },
    { $inc: { seq: 1 } },
    { new: true, upsert: true, session: session || undefined }
  );

  const padded = String(counter.seq).padStart(4, '0');
  return `${prefix}/${fy}/${padded}`;
}
