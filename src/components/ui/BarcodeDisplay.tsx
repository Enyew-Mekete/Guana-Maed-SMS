import React, {useEffect, useRef, useState} from 'react';
import JsBarcode from 'jsbarcode';
import {Barcode} from 'lucide-react';
import QRCode from 'qrcode';
import {
  type BarcodeFormat,
  detectBarcodeFormat,
  isValidEan13,
} from '../../lib/codeGenerators.ts';

export const BarcodeSvg: React.FC<{
  value: string;
  height?: number;
  format?: BarcodeFormat | 'AUTO';
  width?: number;
  displayValue?: boolean;
}> = ({
  value,
  height = 44,
  format = 'AUTO',
  width = 1.6,
  displayValue = true,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (!svgRef.current || !value.trim()) return;
    const clean = value.trim();
    const resolvedFormat: BarcodeFormat =
      format === 'AUTO'
        ? detectBarcodeFormat(clean)
        : format === 'EAN13' && isValidEan13(clean)
        ? 'EAN13'
        : 'CODE128';

    try {
      JsBarcode(svgRef.current, clean, {
        format: resolvedFormat,
        lineColor: '#000000',
        width,
        height,
        displayValue,
        fontSize: 11,
        margin: displayValue ? 4 : 1,
        background: '#ffffff',
      });
    } catch {
      try {
        JsBarcode(svgRef.current, clean, {
          format: 'CODE128',
          lineColor: '#000000',
          width,
          height,
          displayValue,
          fontSize: 11,
          margin: displayValue ? 4 : 1,
          background: '#ffffff',
        });
      } catch {
        // ignore unrenderable intermediate draft input
      }
    }
  }, [value, height, format, width, displayValue]);

  return (
    <div className="inline-block rounded-lg bg-white p-1.5 border border-[var(--brand-primary)]">
      <svg ref={svgRef} />
    </div>
  );
};

export const InlineBarcodePreview: React.FC<{
  value: string;
  format?: BarcodeFormat | 'AUTO';
}> = ({value, format = 'AUTO'}) => {
  const [open, setOpen] = useState(false);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const clean = value.trim();
  const resolvedFormat: BarcodeFormat =
    format === 'AUTO'
      ? detectBarcodeFormat(clean)
      : format === 'EAN13' && isValidEan13(clean)
      ? 'EAN13'
      : 'CODE128';

  useEffect(() => {
    if (!svgRef.current || !clean) return;
    try {
      JsBarcode(svgRef.current, clean, {
        format: resolvedFormat,
        lineColor: '#000000',
        width: 1,
        height: 22,
        displayValue: false,
        margin: 0,
        background: '#ffffff',
      });
    } catch {
      try {
        JsBarcode(svgRef.current, clean, {
          format: 'CODE128',
          lineColor: '#000000',
          width: 1,
          height: 22,
          displayValue: false,
          margin: 0,
          background: '#ffffff',
        });
      } catch {
        // ignore unrenderable intermediate input
      }
    }
  }, [clean, resolvedFormat]);

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        disabled={!clean}
        title={
          clean
            ? `Barcode preview (${resolvedFormat}: ${clean}) — click to inspect`
            : 'Enter or generate a barcode to preview'
        }
        className="h-[38px] px-2.5 rounded-xl border border-[var(--brand-primary)] bg-white text-black inline-flex items-center gap-1.5 hover:bg-slate-50 disabled:opacity-40"
      >
        <Barcode className="w-4 h-4 shrink-0" style={{color: 'var(--brand-primary)'}} />
        {clean && (
          <svg
            ref={svgRef}
            className="h-5 w-14 overflow-hidden pointer-events-none"
            aria-hidden="true"
          />
        )}
      </button>

      {open && clean && (
        <div className="absolute right-0 bottom-full mb-2 z-50 rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 shadow-xl p-3 text-center min-w-[210px]">
          <div className="flex items-center justify-between gap-2 mb-1.5 text-[11px] font-semibold text-black dark:text-white">
            <span>{resolvedFormat === 'EAN13' ? 'EAN-13' : 'Code128'} Preview</span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-[11px] hover:underline"
              style={{color: 'var(--brand-primary)'}}
            >
              Close
            </button>
          </div>
          <BarcodeSvg value={clean} format={format} height={38} />
        </div>
      )}
    </div>
  );
};

export const QrCodeImg: React.FC<{value: string; size?: number}> = ({
  value,
  size = 112,
}) => {
  const [src, setSrc] = useState<string>('');

  useEffect(() => {
    if (!value) return;
    QRCode.toDataURL(value, {
      width: size,
      margin: 1,
      color: {dark: '#000000', light: '#ffffff'},
    })
      .then(setSrc)
      .catch(() => {});
  }, [value, size]);

  if (!src) return null;
  return (
    <img
      src={src}
      alt={`QR Code for ${value}`}
      width={size}
      height={size}
      className="rounded-lg border border-[var(--brand-primary)] bg-white p-1"
    />
  );
};
