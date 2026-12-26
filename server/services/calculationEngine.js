import Decimal from 'decimal.js';

Decimal.set({ precision: 20, rounding: Decimal.ROUND_HALF_UP });

const d = (val) => {
  if (val === null || val === undefined || val === '') return new Decimal(0);
  const num = new Decimal(val);
  if (!num.isFinite()) return new Decimal(0);
  return num;
};

export const roundMoney = (val) => d(val).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
export const roundQty = (val) => d(val).toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toNumber();

export const INDIAN_STATES = [
  'Gujarat',
  'Maharashtra',
  'Rajasthan',
  'Madhya Pradesh',
  'Delhi',
  'Karnataka',
  'Tamil Nadu',
  'Uttar Pradesh',
  'Haryana',
  'Punjab',
  'Telangana',
  'Andhra Pradesh',
  'West Bengal',
  'Bihar',
  'Odisha',
  'Kerala',
  'Goa',
  'Chhattisgarh',
  'Jharkhand',
  'Assam',
  'Uttarakhand',
  'Himachal Pradesh',
  'Jammu and Kashmir',
  'Chandigarh',
  'Dadra and Nagar Haveli and Daman and Diu',
];

function normalizeState(state) {
  if (!state) return '';
  return String(state)
    .toLowerCase()
    .replace(/^\d+\s*[-:]\s*/, '')
    .trim();
}

/**
 * Determine GST tax split based on place-of-supply rules.
 * Intra-state -> CGST_SGST (50/50 split)
 * Inter-state -> IGST (100%)
 */
export function determineTaxType(businessState, partyState, explicitType = null) {
  if (explicitType === 'CGST_SGST' || explicitType === 'IGST') {
    return explicitType;
  }
  const bState = normalizeState(businessState);
  const pState = normalizeState(partyState);
  if (!bState || !pState) return 'CGST_SGST';
  return bState === pState ? 'CGST_SGST' : 'IGST';
}

/**
 * Core single-side line calculation supporting:
 * - GST Exclusive & GST Inclusive
 * - Discount: none, fixed, percentage (applied before GST by default)
 * - CGST/SGST vs IGST split
 * - Additional charges (transport / freight / other)
 */
export function calculateLineAmount({
  quantity = 0,
  rate = 0,
  gstRate = 0,
  gstMode = 'exclusive',
  discountType = 'none',
  discountValue = 0,
  taxType = 'CGST_SGST',
  transportCharges = 0,
  otherCharges = 0,
  applyDiscountAfterGst = false,
}) {
  const qty = d(quantity);
  const unitRate = d(rate);
  const gstPct = d(gstRate);
  const discVal = d(discountValue);
  const transport = d(transportCharges);
  const other = d(otherCharges);

  if (qty.isNegative() || unitRate.isNegative() || gstPct.isNegative() || discVal.isNegative()) {
    throw new Error('Quantity, rate, GST rate, and discount cannot be negative.');
  }

  const gross = qty.times(unitRate);
  const gstDivisor = new Decimal(1).plus(gstPct.dividedBy(100));

  let baseBeforeDiscount = gross;
  let discountAmount = new Decimal(0);
  let taxableAmount = new Decimal(0);
  let gstAmount = new Decimal(0);
  let lineSubtotal = new Decimal(0);

  if (gstMode === 'inclusive') {
    if (applyDiscountAfterGst) {
      taxableAmount = gstPct.isZero() ? gross : gross.dividedBy(gstDivisor);
      gstAmount = gross.minus(taxableAmount);
      discountAmount =
        discountType === 'percentage'
          ? gross.times(discVal).dividedBy(100)
          : discountType === 'fixed'
            ? discVal
            : new Decimal(0);
      if (discountAmount.gt(gross)) discountAmount = gross;
      lineSubtotal = gross.minus(discountAmount);
    } else {
      // Standard GST-inclusive with pre-GST discount:
      // Back out taxable from gross, apply discount to taxable, or discount gross proportionally
      baseBeforeDiscount = gstPct.isZero() ? gross : gross.dividedBy(gstDivisor);
      discountAmount =
        discountType === 'percentage'
          ? baseBeforeDiscount.times(discVal).dividedBy(100)
          : discountType === 'fixed'
            ? discVal
            : new Decimal(0);
      if (discountAmount.gt(baseBeforeDiscount)) discountAmount = baseBeforeDiscount;
      taxableAmount = baseBeforeDiscount.minus(discountAmount);
      gstAmount = taxableAmount.times(gstPct).dividedBy(100);
      lineSubtotal = taxableAmount.plus(gstAmount);
    }
  } else {
    // GST Exclusive
    baseBeforeDiscount = gross;
    discountAmount =
      discountType === 'percentage'
        ? gross.times(discVal).dividedBy(100)
        : discountType === 'fixed'
          ? discVal
          : new Decimal(0);
    if (discountAmount.gt(gross)) discountAmount = gross;
    taxableAmount = gross.minus(discountAmount);
    gstAmount = taxableAmount.times(gstPct).dividedBy(100);
    lineSubtotal = taxableAmount.plus(gstAmount);
  }

  // Round tax split deterministically so cgst + sgst === gstAmount (rounded)
  const roundedTaxable = taxableAmount.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const roundedDiscount = discountAmount.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const roundedGross = gross.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const roundedGst = gstAmount.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  let cgstAmount = new Decimal(0);
  let sgstAmount = new Decimal(0);
  let igstAmount = new Decimal(0);

  if (taxType === 'IGST') {
    igstAmount = roundedGst;
  } else {
    cgstAmount = roundedGst.dividedBy(2).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    sgstAmount = roundedGst.minus(cgstAmount);
  }

  const additionalCharges = transport.plus(other).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const finalAmount = applyDiscountAfterGst
    ? lineSubtotal.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).plus(additionalCharges)
    : roundedTaxable.plus(roundedGst).plus(additionalCharges);

  return {
    grossAmount: roundedGross.toNumber(),
    discountType,
    discountValue: discVal.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    discountAmount: roundedDiscount.toNumber(),
    taxableAmount: roundedTaxable.toNumber(),
    gstRate: gstPct.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    gstMode,
    taxType,
    gstAmount: roundedGst.toNumber(),
    cgstAmount: cgstAmount.toNumber(),
    sgstAmount: sgstAmount.toNumber(),
    igstAmount: igstAmount.toNumber(),
    transportCharges: transport.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    otherCharges: other.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    finalAmount: finalAmount.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
  };
}

/**
 * Full dual-side calculation for a Sales Challan Item (Sales + Purchase + Margin)
 */
export function calculateSalesChallanItem(item, { salesTaxType = 'CGST_SGST', purchaseTaxType = 'CGST_SGST' } = {}) {
  const salesQty = roundQty(item.salesQuantity);
  const purchaseQty = item.purchaseQuantity !== undefined && item.purchaseQuantity !== null && item.purchaseQuantity !== ''
    ? roundQty(item.purchaseQuantity)
    : salesQty;

  const salesCalc = calculateLineAmount({
    quantity: salesQty,
    rate: item.sellingRate,
    gstRate: item.salesGstRate ?? 0,
    gstMode: item.salesGstMode || 'exclusive',
    discountType: item.salesDiscountType || 'none',
    discountValue: item.salesDiscountValue ?? 0,
    taxType: salesTaxType,
    transportCharges: item.transportCharges ?? 0,
    otherCharges: item.otherCharges ?? 0,
  });

  const purchaseCalc = calculateLineAmount({
    quantity: purchaseQty,
    rate: item.purchaseRate ?? 0,
    gstRate: item.purchaseGstRate ?? 0,
    gstMode: item.purchaseGstMode || 'exclusive',
    discountType: item.purchaseDiscountType || 'none',
    discountValue: item.purchaseDiscountValue ?? 0,
    taxType: purchaseTaxType,
    transportCharges: 0,
    otherCharges: 0,
  });

  const grossMargin = d(salesCalc.taxableAmount).minus(purchaseCalc.taxableAmount).toDecimalPlaces(2).toNumber();
  const netContribution = d(salesCalc.taxableAmount)
    .minus(purchaseCalc.taxableAmount)
    .minus(salesCalc.transportCharges)
    .minus(salesCalc.otherCharges)
    .toDecimalPlaces(2)
    .toNumber();
  const marginPercent = salesCalc.taxableAmount > 0
    ? d(grossMargin).dividedBy(salesCalc.taxableAmount).times(100).toDecimalPlaces(2).toNumber()
    : 0;

  return {
    salesQuantity: salesQty,
    purchaseQuantity: purchaseQty,
    sales: salesCalc,
    purchase: purchaseCalc,
    grossMargin,
    netContribution,
    marginPercent,
  };
}

/**
 * Aggregate an array of line calculation results into document totals.
 */
export function aggregateTotals(lines = [], extraHeaderCharges = { transportCharges: 0, otherCharges: 0, roundOff: false }) {
  let grossAmount = new Decimal(0);
  let discountAmount = new Decimal(0);
  let taxableAmount = new Decimal(0);
  let gstAmount = new Decimal(0);
  let cgstAmount = new Decimal(0);
  let sgstAmount = new Decimal(0);
  let igstAmount = new Decimal(0);
  let transportCharges = d(extraHeaderCharges.transportCharges);
  let otherCharges = d(extraHeaderCharges.otherCharges);
  let subtotal = new Decimal(0);

  for (const line of lines) {
    grossAmount = grossAmount.plus(d(line.grossAmount));
    discountAmount = discountAmount.plus(d(line.discountAmount));
    taxableAmount = taxableAmount.plus(d(line.taxableAmount));
    gstAmount = gstAmount.plus(d(line.gstAmount));
    cgstAmount = cgstAmount.plus(d(line.cgstAmount));
    sgstAmount = sgstAmount.plus(d(line.sgstAmount));
    igstAmount = igstAmount.plus(d(line.igstAmount));
    transportCharges = transportCharges.plus(d(line.transportCharges));
    otherCharges = otherCharges.plus(d(line.otherCharges));
    subtotal = subtotal.plus(d(line.finalAmount));
  }

  let finalAmount = subtotal
    .plus(d(extraHeaderCharges.transportCharges))
    .plus(d(extraHeaderCharges.otherCharges))
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  let roundOffAmount = new Decimal(0);
  if (extraHeaderCharges.roundOff) {
    const rounded = finalAmount.toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
    roundOffAmount = rounded.minus(finalAmount);
    finalAmount = rounded;
  }

  return {
    grossAmount: grossAmount.toDecimalPlaces(2).toNumber(),
    discountAmount: discountAmount.toDecimalPlaces(2).toNumber(),
    taxableAmount: taxableAmount.toDecimalPlaces(2).toNumber(),
    gstAmount: gstAmount.toDecimalPlaces(2).toNumber(),
    cgstAmount: cgstAmount.toDecimalPlaces(2).toNumber(),
    sgstAmount: sgstAmount.toDecimalPlaces(2).toNumber(),
    igstAmount: igstAmount.toDecimalPlaces(2).toNumber(),
    transportCharges: transportCharges.toDecimalPlaces(2).toNumber(),
    otherCharges: otherCharges.toDecimalPlaces(2).toNumber(),
    roundOffAmount: roundOffAmount.toDecimalPlaces(2).toNumber(),
    finalAmount: finalAmount.toNumber(),
  };
}

export function computeOutstandingAndStatus(totalAmount, paidAmount, dueDate = null) {
  const total = d(totalAmount);
  const paid = d(paidAmount);
  const outstanding = Decimal.max(0, total.minus(paid)).toDecimalPlaces(2).toNumber();

  let status = 'unpaid';
  if (paid.gte(total) && total.gt(0)) {
    status = 'paid';
  } else if (total.isZero()) {
    status = 'paid';
  } else if (paid.gt(0) && paid.lt(total)) {
    status = 'partial';
  }

  if (status !== 'paid' && dueDate) {
    const due = new Date(dueDate);
    if (!Number.isNaN(due.getTime()) && due < new Date()) {
      status = 'overdue';
    }
  }

  return {
    outstandingAmount: outstanding,
    paymentStatus: status,
  };
}

export function getFinancialYear(dateInput = new Date(), startMonth = 4) {
  const dt = new Date(dateInput);
  const year = dt.getFullYear();
  const month = dt.getMonth() + 1;
  if (month >= startMonth) {
    return `${year}-${String(year + 1).slice(-2)}`;
  }
  return `${year - 1}-${String(year).slice(-2)}`;
}

export function computeDueDate(invoiceDate, creditPeriodDays = 30) {
  const dt = new Date(invoiceDate);
  dt.setDate(dt.getDate() + (Number(creditPeriodDays) || 0));
  return dt;
}
