import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {
  calculateLineAmount,
  calculateSalesChallanItem,
  aggregateTotals,
  determineTaxType,
  computeOutstandingAndStatus,
  getFinancialYear,
} from '../server/services/calculationEngine.js';
import { sanitizeValue, escapeRegex } from '../server/utils/sanitize.js';
import { generateCsv } from '../server/utils/csvExport.js';
import app from '../api/index.js';

test('GST Exclusive calculation with CGST/SGST split', () => {
  const res = calculateLineAmount({
    quantity: 100,
    rate: 1500,
    gstRate: 5,
    gstMode: 'exclusive',
    discountType: 'none',
    taxType: 'CGST_SGST',
  });
  assert.equal(res.grossAmount, 150000);
  assert.equal(res.taxableAmount, 150000);
  assert.equal(res.gstAmount, 7500);
  assert.equal(res.cgstAmount, 3750);
  assert.equal(res.sgstAmount, 3750);
  assert.equal(res.igstAmount, 0);
  assert.equal(res.finalAmount, 157500);
});

test('GST Inclusive calculation backs out exact taxable & GST', () => {
  const res = calculateLineAmount({
    quantity: 10,
    rate: 118,
    gstRate: 18,
    gstMode: 'inclusive',
    taxType: 'IGST',
  });
  assert.equal(res.grossAmount, 1180);
  assert.equal(res.taxableAmount, 1000);
  assert.equal(res.gstAmount, 180);
  assert.equal(res.igstAmount, 180);
  assert.equal(res.cgstAmount, 0);
  assert.equal(res.finalAmount, 1180);
});

test('Percentage and fixed discount applied before GST', () => {
  const pct = calculateLineAmount({
    quantity: 10,
    rate: 1000,
    gstRate: 18,
    gstMode: 'exclusive',
    discountType: 'percentage',
    discountValue: 10,
  });
  assert.equal(pct.discountAmount, 1000);
  assert.equal(pct.taxableAmount, 9000);
  assert.equal(pct.gstAmount, 1620);
  assert.equal(pct.finalAmount, 10620);

  const fixed = calculateLineAmount({
    quantity: 10,
    rate: 1000,
    gstRate: 5,
    gstMode: 'exclusive',
    discountType: 'fixed',
    discountValue: 500,
    transportCharges: 1200,
    otherCharges: 300,
  });
  assert.equal(fixed.taxableAmount, 9500);
  assert.equal(fixed.gstAmount, 475);
  assert.equal(fixed.finalAmount, 11475);
});

test('Dual-side Sales Challan Item computes separate purchase, sales & margin', () => {
  const res = calculateSalesChallanItem(
    {
      purchaseQuantity: 100,
      purchaseRate: 1200,
      purchaseGstRate: 5,
      purchaseGstMode: 'exclusive',
      salesQuantity: 100,
      sellingRate: 1500,
      salesGstRate: 5,
      salesGstMode: 'exclusive',
      transportCharges: 2000,
    },
    { salesTaxType: 'CGST_SGST', purchaseTaxType: 'IGST' }
  );
  assert.equal(res.purchase.taxableAmount, 120000);
  assert.equal(res.purchase.igstAmount, 6000);
  assert.equal(res.sales.taxableAmount, 150000);
  assert.equal(res.sales.cgstAmount, 3750);
  assert.equal(res.grossMargin, 30000);
  assert.equal(res.netContribution, 28000);
  assert.equal(res.marginPercent, 20);
});

test('Aggregate totals and optional round-off', () => {
  const l1 = calculateLineAmount({ quantity: 3, rate: 333.33, gstRate: 5 });
  const l2 = calculateLineAmount({ quantity: 1, rate: 100.12, gstRate: 18 });
  const agg = aggregateTotals([l1, l2], { roundOff: true });
  assert.equal(agg.finalAmount, Math.round(l1.finalAmount + l2.finalAmount));
  assert.equal(Number((l1.finalAmount + l2.finalAmount + agg.roundOffAmount).toFixed(2)), agg.finalAmount);
});

test('Place-of-supply tax type detection', () => {
  assert.equal(determineTaxType('Gujarat', '24-Gujarat'), 'CGST_SGST');
  assert.equal(determineTaxType('Gujarat', 'Maharashtra'), 'IGST');
  assert.equal(determineTaxType('Gujarat', 'Rajasthan'), 'IGST');
});

test('Payment status and financial year helpers', () => {
  assert.deepEqual(computeOutstandingAndStatus(10000, 0), { outstandingAmount: 10000, paymentStatus: 'unpaid' });
  assert.deepEqual(computeOutstandingAndStatus(10000, 4000), { outstandingAmount: 6000, paymentStatus: 'partial' });
  assert.deepEqual(computeOutstandingAndStatus(10000, 10000), { outstandingAmount: 0, paymentStatus: 'paid' });
  assert.equal(computeOutstandingAndStatus(10000, 2000, '2020-01-01').paymentStatus, 'overdue');

  assert.equal(getFinancialYear('2026-12-24', 4), '2026-27');
  assert.equal(getFinancialYear('2026-02-15', 4), '2025-26');
});

test('NoSQL sanitizer & regex escape prevent injection', () => {
  const clean = sanitizeValue({ name: 'test', $gt: '', nested: { 'a.b': 1, ok: 2 } });
  assert.deepEqual(clean, { name: 'test', nested: { ok: 2 } });
  assert.equal(escapeRegex('a+b*c?'), 'a\\+b\\*c\\?');
});

test('CSV export neutralizes formula injection', () => {
  const csv = generateCsv(
    [{ label: 'Name', key: 'name' }, { label: 'Formula', key: 'f' }],
    [{ name: 'Sand, "Reti"', f: '=SUM(A1:A2)' }]
  );
  assert.ok(csv.includes('"Sand, ""Reti"""'));
  assert.ok(csv.includes("'=SUM(A1:A2)"));
});

test('Express serverless entry point responds on /api/health with JSON', async () => {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/health`);
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.service, 'SHIVSHAKTI ENTERPRISE API');

    const res404 = await fetch(`http://127.0.0.1:${port}/api/nonexistent-route`);
    // Without MONGODB_URI, middleware returns 503 JSON (still JSON, never HTML)
    assert.ok(res404.headers.get('content-type')?.includes('application/json'));
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
