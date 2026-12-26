import Decimal from 'decimal.js';

Decimal.set({ precision: 20, rounding: Decimal.ROUND_HALF_UP });

const d = (v) => {
  if (v === '' || v === null || v === undefined) return new Decimal(0);
  try {
    const x = new Decimal(v);
    return x.isFinite() ? x : new Decimal(0);
  } catch {
    return new Decimal(0);
  }
};

/**
 * Advisory client-side preview matching backend calculationEngine.js.
 * Backend ALWAYS recalculates and validates authoritative financial totals.
 */
export function previewLineCalc({
  quantity = 0,
  rate = 0,
  gstRate = 0,
  gstMode = 'exclusive',
  discountType = 'none',
  discountValue = 0,
  transportCharges = 0,
  otherCharges = 0,
}) {
  const qty = Decimal.max(0, d(quantity));
  const r = Decimal.max(0, d(rate));
  const g = Decimal.max(0, d(gstRate));
  const dv = Decimal.max(0, d(discountValue));
  const tr = Decimal.max(0, d(transportCharges));
  const ot = Decimal.max(0, d(otherCharges));

  const gross = qty.times(r);
  const divisor = new Decimal(1).plus(g.dividedBy(100));

  let base = gstMode === 'inclusive' && !g.isZero() ? gross.dividedBy(divisor) : gross;
  let disc =
    discountType === 'percentage'
      ? base.times(dv).dividedBy(100)
      : discountType === 'fixed'
        ? dv
        : new Decimal(0);
  if (disc.gt(base)) disc = base;

  const taxable = base.minus(disc).toDecimalPlaces(2);
  const gstAmt = taxable.times(g).dividedBy(100).toDecimalPlaces(2);
  const total = taxable.plus(gstAmt).plus(tr).plus(ot).toDecimalPlaces(2);

  return {
    gross: gross.toDecimalPlaces(2).toNumber(),
    discount: disc.toDecimalPlaces(2).toNumber(),
    taxable: taxable.toNumber(),
    gst: gstAmt.toNumber(),
    total: total.toNumber(),
  };
}
