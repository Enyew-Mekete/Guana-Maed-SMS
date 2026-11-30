import React, {useRef, useState} from 'react';
import {Barcode, CheckCircle2, ScanLine, XCircle} from 'lucide-react';
import {findProductByScanCode} from '../../lib/codeGenerators.ts';
import type {Product} from '../../types/index.ts';

interface BarcodeScannerInputProps {
  products: Product[];
  onProductScanned: (product: Product) => void;
  placeholder?: string;
  label?: string;
  autoFocus?: boolean;
  onNotFound?: (rawCode: string) => void;
  className?: string;
}

export const BarcodeScannerInput: React.FC<BarcodeScannerInputProps> = ({
  products,
  onProductScanned,
  placeholder = 'Scan Barcode or type SKU + press Enter...',
  label,
  autoFocus = false,
  onNotFound,
  className = '',
}) => {
  const [code, setCode] = useState('');
  const [feedback, setFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const handleScanSubmit = (raw?: string) => {
    const query = (raw ?? code).trim();
    if (!query) return;

    const match = findProductByScanCode(products, query);
    if (match) {
      onProductScanned(match);
      setFeedback({
        type: 'ok',
        text: `Matched: ${match.name} (${match.sku})`,
      });
      setCode('');
      inputRef.current?.focus();
    } else {
      setFeedback({
        type: 'err',
        text: `No product found matching "${query}"`,
      });
      onNotFound?.(query);
      inputRef.current?.select();
    }
  };

  return (
    <div className={`space-y-1.5 ${className}`}>
      {label && (
        <label className="flex items-center gap-1.5 text-xs font-semibold text-black dark:text-white">
          <ScanLine className="w-3.5 h-3.5" style={{color: 'var(--brand-primary)'}} />
          {label}
        </label>
      )}
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Barcode
            className="w-4 h-4 absolute left-3 top-2.5 pointer-events-none"
            style={{color: 'var(--brand-primary)'}}
          />
          <input
            ref={inputRef}
            type="text"
            autoFocus={autoFocus}
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              if (feedback) setFeedback(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                e.stopPropagation();
                handleScanSubmit();
              }
            }}
            placeholder={placeholder}
            className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm font-mono rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-black dark:text-white focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]"
          />
        </div>
        <button
          type="button"
          onClick={() => handleScanSubmit()}
          disabled={!code.trim()}
          style={{backgroundColor: 'var(--brand-btn)'}}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-white hover:opacity-95 disabled:opacity-45 whitespace-nowrap"
        >
          <ScanLine className="w-3.5 h-3.5" />
          Scan
        </button>
      </div>
      {feedback && (
        <p
          className={`flex items-center gap-1.5 text-[11px] font-medium ${
            feedback.type === 'ok'
              ? 'text-emerald-600 dark:text-emerald-400'
              : 'text-red-600 dark:text-red-400'
          }`}
        >
          {feedback.type === 'ok' ? (
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <XCircle className="w-3.5 h-3.5 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </p>
      )}
    </div>
  );
};
