import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';

export interface ExportColumn {
  header: string;
  key: string;
}

function getRowValues(
  rows: Array<Record<string, unknown>>,
  columns: ExportColumn[]
) {
  return rows.map((r) =>
    columns.map((c) => {
      const val = r[c.key];
      if (val === null || val === undefined) return '';
      if (typeof val === 'number') return val;
      return String(val);
    })
  );
}

export function exportToCSV(
  filename: string,
  columns: ExportColumn[],
  rows: Array<Record<string, unknown>>
) {
  const header = columns.map((c) => `"${c.header.replace(/"/g, '""')}"`).join(',');
  const body = getRowValues(rows, columns)
    .map((line) =>
      line.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')
    )
    .join('\n');
  const blob = new Blob([`${header}\n${body}`], {type: 'text/csv;charset=utf-8;'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportToExcel(
  filename: string,
  sheetName: string,
  columns: ExportColumn[],
  rows: Array<Record<string, unknown>>
) {
  const formatted = rows.map((r) => {
    const obj: Record<string, unknown> = {};
    for (const col of columns) {
      obj[col.header] = r[col.key] ?? '';
    }
    return obj;
  });
  const ws = XLSX.utils.json_to_sheet(formatted);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 30));
  XLSX.writeFile(wb, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export function exportToPDF(params: {
  filename: string;
  title: string;
  subtitle?: string;
  companyName?: string;
  columns: ExportColumn[];
  rows: Array<Record<string, unknown>>;
}) {
  const doc = new jsPDF({orientation: params.columns.length > 6 ? 'landscape' : 'portrait'});
  doc.setFontSize(16);
  doc.setTextColor(7, 135, 245);
  doc.text(params.companyName || "Guansa Ma'ed", 14, 16);

  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text(params.title, 14, 24);

  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `${params.subtitle ? `${params.subtitle} · ` : ''}Generated: ${new Date().toLocaleString()}`,
    14,
    30
  );

  autoTable(doc, {
    startY: 36,
    head: [params.columns.map((c) => c.header)],
    body: getRowValues(params.rows, params.columns),
    styles: {fontSize: 8.5, cellPadding: 2.5},
    headStyles: {fillColor: [7, 135, 245], textColor: 255, fontStyle: 'bold'},
    alternateRowStyles: {fillColor: [248, 250, 252]},
  });

  doc.save(params.filename.endsWith('.pdf') ? params.filename : `${params.filename}.pdf`);
}

export async function parseExcelOrCsvFile(
  file: File
): Promise<Array<Record<string, unknown>>> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, {type: 'array'});
  const firstSheet = wb.SheetNames[0];
  if (!firstSheet) return [];
  const ws = wb.Sheets[firstSheet];
  return XLSX.utils.sheet_to_json<Record<string, unknown>>(ws);
}

export function triggerPrint() {
  window.print();
}
