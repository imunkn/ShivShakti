function escapeCsvCell(value) {
  if (value === null || value === undefined) return '';
  let str = String(value);
  // Neutralize CSV formula injection
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function generateCsv(columns, rows) {
  const header = columns.map((c) => escapeCsvCell(c.label)).join(',');
  const body = rows.map((row) =>
    columns
      .map((c) => {
        const val = typeof c.accessor === 'function' ? c.accessor(row) : row[c.key];
        return escapeCsvCell(val);
      })
      .join(',')
  );
  return `\uFEFF${[header, ...body].join('\r\n')}`;
}

export function sendCsvResponse(res, filename, columns, rows) {
  const csv = generateCsv(columns, rows);
  const safeFilename = String(filename || 'export.csv').replace(/[^a-zA-Z0-9._-]/g, '_');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
  res.status(200).send(csv);
}
