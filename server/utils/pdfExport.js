import PDFDocument from 'pdfkit';

const BRAND_PRIMARY = '#0F2C59';
const BRAND_ACCENT = '#F26419';
const TEXT_DARK = '#0F172A';
const TEXT_MUTED = '#64748B';
const BORDER_LIGHT = '#CBD5E1';
const BG_SOFT = '#F7F9FC';

export function fmtINR(num) {
  const n = Number(num) || 0;
  return `Rs. ${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function fmtDate(dt) {
  if (!dt) return '-';
  const d = new Date(dt);
  if (Number.isNaN(d.getTime())) return '-';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function getPdfLogoBuffer(companyProfile) {
  const mime = companyProfile?.logo?.mimeType || '';
  if (!['image/png', 'image/jpeg', 'image/jpg'].includes(mime)) return null;
  const bin = companyProfile?.logoBinary;
  if (!bin) return null;
  return Buffer.isBuffer(bin) ? bin : Buffer.from(bin.buffer || bin);
}

/**
 * Serverless-compatible PDF table report generator streamed directly to HTTP response.
 */
export function sendTablePdf(res, { filename, title, subtitle, companyProfile, columns, rows, summaryCards = [], landscape = true }) {
  const safeFilename = String(filename || 'report.pdf').replace(/[^a-zA-Z0-9._-]/g, '_');
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);

  const doc = new PDFDocument({
    size: 'A4',
    layout: landscape ? 'landscape' : 'portrait',
    margin: 28,
    bufferPages: true,
  });

  doc.pipe(res);

  const pageWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const startX = doc.page.margins.left;

  // Brand header bar
  doc.rect(startX, 24, pageWidth, 46).fill(BRAND_PRIMARY);
  doc.rect(startX, 70, pageWidth, 3).fill(BRAND_ACCENT);

  const logoBuf = getPdfLogoBuffer(companyProfile);
  let textOffsetX = startX + 12;
  if (logoBuf) {
    try {
      doc.roundedRect(startX + 10, 29, 36, 36, 3).fill('#FFFFFF');
      doc.image(logoBuf, startX + 12, 31, { fit: [32, 32], align: 'center', valign: 'center' });
      textOffsetX = startX + 54;
    } catch {
      textOffsetX = startX + 12;
    }
  }

  doc
    .fillColor('#FFFFFF')
    .font('Helvetica-Bold')
    .fontSize(15)
    .text(companyProfile?.businessName || 'SHIVSHAKTI ENTERPRISE', textOffsetX, 33, { width: pageWidth * 0.56 });

  doc
    .font('Helvetica')
    .fontSize(8)
    .fillColor('#E2E8F0')
    .text(
      [companyProfile?.address, companyProfile?.city, companyProfile?.state, companyProfile?.gstin ? `GSTIN: ${companyProfile.gstin}` : '']
        .filter(Boolean)
        .join(' | ') || 'Construction Material Trading & Supply',
      textOffsetX,
      52,
      { width: pageWidth * 0.64 }
    );

  doc
    .fillColor('#FFFFFF')
    .font('Helvetica-Bold')
    .fontSize(11)
    .text(title, startX + pageWidth * 0.62, 35, { width: pageWidth * 0.36, align: 'right' });

  doc
    .font('Helvetica')
    .fontSize(8)
    .fillColor('#E2E8F0')
    .text(subtitle || `Generated: ${fmtDate(new Date())}`, startX + pageWidth * 0.62, 52, {
      width: pageWidth * 0.36,
      align: 'right',
    });

  let y = 84;

  // Summary cards
  if (summaryCards.length > 0) {
    const gap = 8;
    const cardW = (pageWidth - gap * (summaryCards.length - 1)) / summaryCards.length;
    summaryCards.forEach((card, idx) => {
      const cx = startX + idx * (cardW + gap);
      doc.roundedRect(cx, y, cardW, 34, 3).fillAndStroke(BG_SOFT, BORDER_LIGHT);
      doc.fillColor(TEXT_MUTED).font('Helvetica').fontSize(7).text(card.label, cx + 6, y + 6, { width: cardW - 12 });
      doc.fillColor(BRAND_PRIMARY).font('Helvetica-Bold').fontSize(9.5).text(String(card.value), cx + 6, y + 18, { width: cardW - 12 });
    });
    y += 44;
  }

  // Table column widths
  const totalWeight = columns.reduce((s, c) => s + (c.width || 1), 0);
  const colWidths = columns.map((c) => ((c.width || 1) / totalWeight) * pageWidth);

  const drawTableHeader = () => {
    doc.rect(startX, y, pageWidth, 20).fill(BRAND_PRIMARY);
    let x = startX;
    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(7.2);
    columns.forEach((col, i) => {
      doc.text(col.label, x + 3, y + 6, {
        width: colWidths[i] - 6,
        align: col.align || 'left',
        lineBreak: false,
        ellipsis: true,
      });
      x += colWidths[i];
    });
    y += 20;
  };

  drawTableHeader();

  rows.forEach((row, rIdx) => {
    if (y > doc.page.height - 50) {
      doc.addPage();
      y = 32;
      drawTableHeader();
    }

    if (rIdx % 2 === 1) {
      doc.rect(startX, y, pageWidth, 16).fill('#F8FAFC');
    }
    doc.moveTo(startX, y + 16).lineTo(startX + pageWidth, y + 16).strokeColor('#E2E8F0').lineWidth(0.4).stroke();

    let x = startX;
    doc.fillColor(TEXT_DARK).font('Helvetica').fontSize(7);
    columns.forEach((col, i) => {
      const val = typeof col.accessor === 'function' ? col.accessor(row) : row[col.key];
      doc.text(val === null || val === undefined ? '-' : String(val), x + 3, y + 4.5, {
        width: colWidths[i] - 6,
        align: col.align || 'left',
        lineBreak: false,
        ellipsis: true,
      });
      x += colWidths[i];
    });
    y += 16;
  });

  if (rows.length === 0) {
    doc.fillColor(TEXT_MUTED).font('Helvetica').fontSize(9).text('No records found for the selected filters.', startX, y + 16, {
      width: pageWidth,
      align: 'center',
    });
  }

  // Page footers
  const pages = doc.bufferedPageRange();
  for (let i = 0; i < pages.count; i++) {
    doc.switchToPage(i);
    doc
      .fillColor(TEXT_MUTED)
      .font('Helvetica')
      .fontSize(7)
      .text(
        `${companyProfile?.businessName || 'SHIVSHAKTI ENTERPRISE'} • Confidential Accounting Record`,
        startX,
        doc.page.height - 20,
        { width: pageWidth * 0.7 }
      )
      .text(`Page ${i + 1} of ${pages.count}`, startX + pageWidth * 0.7, doc.page.height - 20, {
        width: pageWidth * 0.3,
        align: 'right',
      });
  }

  doc.end();
}

/**
 * Serverless-compatible Tax Invoice PDF generator
 */
export function sendInvoicePdf(res, { invoice, companyProfile }) {
  const safeFilename = `${invoice.invoiceNumber || 'invoice'}.pdf`.replace(/[^a-zA-Z0-9._-]/g, '_');
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);

  const doc = new PDFDocument({ size: 'A4', margin: 32, bufferPages: true });
  doc.pipe(res);

  const pageWidth = doc.page.width - 64;
  const startX = 32;

  // Header
  doc.rect(startX, 28, pageWidth, 64).fill(BRAND_PRIMARY);
  doc.rect(startX, 92, pageWidth, 3).fill(BRAND_ACCENT);

  const invLogoBuf = getPdfLogoBuffer(companyProfile);
  let invTextX = startX + 14;
  if (invLogoBuf) {
    try {
      doc.roundedRect(startX + 12, 36, 48, 48, 4).fill('#FFFFFF');
      doc.image(invLogoBuf, startX + 15, 39, { fit: [42, 42], align: 'center', valign: 'center' });
      invTextX = startX + 70;
    } catch {
      invTextX = startX + 14;
    }
  }

  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(16).text(companyProfile?.businessName || 'SHIVSHAKTI ENTERPRISE', invTextX, 38);
  doc
    .font('Helvetica')
    .fontSize(8.2)
    .fillColor('#E2E8F0')
    .text(companyProfile?.tagline || 'Construction Material Trading & Supply', invTextX, 58)
    .text(
      [companyProfile?.address, companyProfile?.city, companyProfile?.state, companyProfile?.pincode].filter(Boolean).join(', ') || 'Gujarat, India',
      invTextX,
      70
    );

  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(14).text('TAX INVOICE', startX + pageWidth - 180, 38, { width: 166, align: 'right' });
  doc
    .font('Helvetica')
    .fontSize(8.5)
    .fillColor('#E2E8F0')
    .text(`Invoice No: ${invoice.invoiceNumber}`, startX + pageWidth - 200, 58, { width: 186, align: 'right' })
    .text(`Date: ${fmtDate(invoice.invoiceDate)} | Due: ${fmtDate(invoice.dueDate)}`, startX + pageWidth - 220, 71, { width: 206, align: 'right' });

  let y = 108;

  // Seller GSTIN & Period Box
  const half = (pageWidth - 12) / 2;
  doc.roundedRect(startX, y, half, 72, 3).fillAndStroke(BG_SOFT, BORDER_LIGHT);
  doc.roundedRect(startX + half + 12, y, half, 72, 3).fillAndStroke(BG_SOFT, BORDER_LIGHT);

  doc.fillColor(TEXT_MUTED).font('Helvetica-Bold').fontSize(7.5).text('BILL TO (COMPANY)', startX + 10, y + 8);
  doc.fillColor(TEXT_DARK).font('Helvetica-Bold').fontSize(10).text(invoice.companySnapshot?.companyName || invoice.company?.companyName || '-', startX + 10, y + 20);
  doc.font('Helvetica').fontSize(8).fillColor(TEXT_DARK)
    .text(invoice.companySnapshot?.billingAddress || '-', startX + 10, y + 34, { width: half - 20 })
    .text(`State: ${invoice.companySnapshot?.state || '-'}  |  GSTIN: ${invoice.companySnapshot?.gstin || 'Unregistered'}`, startX + 10, y + 54);

  const rx = startX + half + 12;
  doc.fillColor(TEXT_MUTED).font('Helvetica-Bold').fontSize(7.5).text('INVOICE DETAILS', rx + 10, y + 8);
  doc.fillColor(TEXT_DARK).font('Helvetica').fontSize(8.5)
    .text(`Billing Period: ${fmtDate(invoice.periodFrom)} to ${fmtDate(invoice.periodTo)}`, rx + 10, y + 21)
    .text(`Project: ${invoice.projectNameSnapshot || 'All Projects'}`, rx + 10, y + 34)
    .text(`Seller GSTIN: ${companyProfile?.gstin || '-'}`, rx + 10, y + 47)
    .text(`Tax Type: ${invoice.taxType === 'IGST' ? 'IGST (Inter-State)' : 'CGST + SGST (Intra-State)'}`, rx + 10, y + 59);

  y += 84;

  // Material summary table
  const cols = [
    { label: 'Material', w: 120, align: 'left' },
    { label: 'HSN', w: 46, align: 'left' },
    { label: 'Qty', w: 46, align: 'right' },
    { label: 'Unit', w: 36, align: 'center' },
    { label: 'Rate', w: 58, align: 'right' },
    { label: 'Taxable', w: 66, align: 'right' },
    { label: 'GST %', w: 36, align: 'right' },
    { label: 'GST Amt', w: 58, align: 'right' },
    { label: 'Total', w: 65, align: 'right' },
  ];
  const scale = pageWidth / cols.reduce((s, c) => s + c.w, 0);

  doc.rect(startX, y, pageWidth, 20).fill(BRAND_PRIMARY);
  let x = startX;
  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(7.5);
  cols.forEach((c) => {
    doc.text(c.label, x + 3, y + 6, { width: c.w * scale - 6, align: c.align });
    x += c.w * scale;
  });
  y += 20;

  (invoice.groupedItems || []).forEach((item, idx) => {
    if (idx % 2 === 1) doc.rect(startX, y, pageWidth, 20).fill('#F8FAFC');
    doc.moveTo(startX, y + 20).lineTo(startX + pageWidth, y + 20).strokeColor('#E2E8F0').lineWidth(0.5).stroke();

    const values = [
      item.materialName,
      item.hsnCode || '-',
      Number(item.quantity).toFixed(2),
      item.unit || '-',
      Number(item.rate).toFixed(2),
      Number(item.taxableAmount).toFixed(2),
      `${item.gstRate}%`,
      Number(item.gstAmount).toFixed(2),
      Number(item.totalAmount).toFixed(2),
    ];

    x = startX;
    doc.fillColor(TEXT_DARK).font('Helvetica').fontSize(7.5);
    cols.forEach((c, i) => {
      doc.text(values[i], x + 3, y + 6, { width: c.w * scale - 6, align: c.align, ellipsis: true });
      x += c.w * scale;
    });
    y += 20;
  });

  y += 14;

  // Totals block (right aligned) + Bank details (left aligned)
  const totalsW = 210;
  const totalsX = startX + pageWidth - totalsW;
  const bankW = pageWidth - totalsW - 14;

  doc.roundedRect(startX, y, bankW, 108, 3).fillAndStroke(BG_SOFT, BORDER_LIGHT);
  doc.fillColor(TEXT_MUTED).font('Helvetica-Bold').fontSize(7.5).text('BANK DETAILS', startX + 10, y + 8);
  const b = companyProfile?.bankDetails || {};
  doc.fillColor(TEXT_DARK).font('Helvetica').fontSize(8)
    .text(`Bank: ${b.bankName || '-'}`, startX + 10, y + 22)
    .text(`A/C Name: ${b.accountName || companyProfile?.businessName || 'SHIVSHAKTI ENTERPRISE'}`, startX + 10, y + 34)
    .text(`A/C No: ${b.accountNumber || '-'}`, startX + 10, y + 46)
    .text(`IFSC: ${b.ifscCode || '-'}  |  Branch: ${b.branch || '-'}`, startX + 10, y + 58);

  doc.fillColor(TEXT_MUTED).font('Helvetica-Bold').fontSize(7).text('TERMS & CONDITIONS', startX + 10, y + 73);
  doc.fillColor(TEXT_MUTED).font('Helvetica').fontSize(6.8).text(companyProfile?.invoiceSettings?.termsAndConditions || 'Subject to local jurisdiction.', startX + 10, y + 83, {
    width: bankW - 20,
    height: 22,
  });

  const rows = [
    ['Taxable Value', fmtINR(invoice.taxableAmount)],
    ['Discount', fmtINR(invoice.discountAmount)],
    ...(invoice.taxType === 'IGST'
      ? [['IGST', fmtINR(invoice.igstAmount)]]
      : [
          ['CGST', fmtINR(invoice.cgstAmount)],
          ['SGST', fmtINR(invoice.sgstAmount)],
        ]),
    ['Transport / Other', fmtINR((invoice.transportCharges || 0) + (invoice.otherCharges || 0))],
    ['Round Off', fmtINR(invoice.roundOffAmount || 0)],
  ];

  let ty = y;
  rows.forEach(([label, val]) => {
    doc.fillColor(TEXT_MUTED).font('Helvetica').fontSize(8).text(label, totalsX + 8, ty + 3, { width: 100 });
    doc.fillColor(TEXT_DARK).font('Helvetica').fontSize(8).text(val, totalsX + 100, ty + 3, { width: totalsW - 108, align: 'right' });
    ty += 14;
  });

  ty += 2;
  doc.rect(totalsX, ty, totalsW, 24).fill(BRAND_PRIMARY);
  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(9.5)
    .text('GRAND TOTAL', totalsX + 8, ty + 7, { width: 90 })
    .text(fmtINR(invoice.finalAmount), totalsX + 94, ty + 7, { width: totalsW - 102, align: 'right' });

  y += 122;

  // Payment Summary strip
  doc.roundedRect(startX, y, pageWidth, 24, 3).fillAndStroke('#EFF6FF', '#BFDBFE');
  doc.fillColor(BRAND_PRIMARY).font('Helvetica-Bold').fontSize(8.5)
    .text(`Paid: ${fmtINR(invoice.paidAmount)}`, startX + 12, y + 8)
    .text(`Outstanding: ${fmtINR(invoice.outstandingAmount)}`, startX + 200, y + 8)
    .text(`Status: ${(invoice.paymentStatus || 'unpaid').toUpperCase()}`, startX + pageWidth - 150, y + 8, { width: 138, align: 'right' });

  y += 38;

  // Challan references
  if ((invoice.challanRefs || []).length > 0) {
    doc.fillColor(BRAND_PRIMARY).font('Helvetica-Bold').fontSize(8.5).text('INCLUDED CHALLAN REFERENCES', startX, y);
    y += 14;
    doc.font('Helvetica').fontSize(7.2).fillColor(TEXT_MUTED);
    (invoice.challanRefs || []).forEach((ref) => {
      if (y > doc.page.height - 60) {
        doc.addPage();
        y = 36;
      }
      doc.text(
        `${fmtDate(ref.date)}  |  ${ref.challanNumber}  |  Vehicle: ${ref.vehicleNumber}  |  Project: ${ref.projectName || '-'}  |  ${fmtINR(ref.amount)}`,
        startX,
        y
      );
      y += 12;
    });
  }

  doc.fillColor(TEXT_DARK).font('Helvetica-Bold').fontSize(8.5)
    .text(companyProfile?.invoiceSettings?.footerNote || 'For SHIVSHAKTI ENTERPRISE — Authorized Signatory', startX, doc.page.height - 48, {
      width: pageWidth,
      align: 'right',
    });

  doc.end();
}
