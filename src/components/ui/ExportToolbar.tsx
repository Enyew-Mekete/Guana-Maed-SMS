import React, {useEffect, useRef, useState} from 'react';
import {
  ChevronDown,
  Download,
  FileSpreadsheet,
  FileText,
  Printer,
  Table2,
} from 'lucide-react';
import {
  type ExportColumn,
  exportToCSV,
  exportToExcel,
  exportToPDF,
  triggerPrint,
} from '../../lib/exportUtils.ts';
import {useAuth} from '../../context/AuthContext.tsx';

interface ExportToolbarProps {
  filename: string;
  title: string;
  subtitle?: string;
  columns: ExportColumn[];
  rows: Array<Record<string, unknown>>;
}

export const ExportToolbar: React.FC<ExportToolbarProps> = ({
  filename,
  title,
  subtitle,
  columns,
  rows,
}) => {
  const {data} = useAuth();
  const companyName = data?.config?.company?.name || "Guansa Ma'ed";
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative inline-block no-print">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 text-black dark:text-white hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
        aria-expanded={open}
        aria-haspopup="menu"
      >
        <Download className="w-3.5 h-3.5" style={{color: 'var(--brand-primary)'}} />
        <span>Export Report</span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-black dark:text-white transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-1.5 w-44 rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 shadow-xl z-40 p-1.5 space-y-0.5"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              exportToPDF({filename, title, subtitle, companyName, columns, rows});
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-lg text-black dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800 text-left"
          >
            <FileText className="w-4 h-4 text-red-500 shrink-0" />
            <span>As PDF</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              exportToExcel(filename, title, columns, rows);
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-lg text-black dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800 text-left"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>As Excel</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              exportToCSV(filename, columns, rows);
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-lg text-black dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800 text-left"
          >
            <Table2 className="w-4 h-4 text-sky-600 shrink-0" />
            <span>As CSV</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              triggerPrint();
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-lg text-black dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800 text-left"
          >
            <Printer className="w-4 h-4 text-black dark:text-white shrink-0" />
            <span>Print</span>
          </button>
        </div>
      )}
    </div>
  );
};
