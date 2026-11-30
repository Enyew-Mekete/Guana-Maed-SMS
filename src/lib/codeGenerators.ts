export type BarcodeFormat = 'EAN13' | 'CODE128';

export const DUPLICATE_SKU_ERROR =
  'SKU already exists in another product. Please use a unique SKU.';
export const DUPLICATE_BARCODE_ERROR =
  'Barcode already exists in the system. Please enter a unique barcode.';

export function normalizeSku(raw: string): string {
  return String(raw || '').trim().toUpperCase();
}

export function normalizeBarcode(raw: string): string {
  return String(raw || '').trim();
}

export function extractSkuPrefix(productName: string): string {
  const letters = String(productName || '')
    .replace(/[^a-zA-Z]/g, '')
    .toUpperCase();
  if (!letters) return 'PRD';
  return letters.slice(0, 3).padEnd(3, 'X');
}

export function generateNextSku(
  productName: string,
  existingProducts: Array<{id?: string; sku?: string | null}>,
  excludeId?: string
): string {
  const prefix = extractSkuPrefix(productName);
  const used = new Set<string>();
  let maxForPrefix = 0;
  const prefixPattern = new RegExp(`^GM-${prefix}-(\\d+)$`, 'i');

  for (const p of existingProducts) {
    if (excludeId && p.id === excludeId) continue;
    const s = normalizeSku(p.sku || '');
    if (!s) continue;
    used.add(s);
    const m = s.match(prefixPattern);
    if (m) {
      const n = Number.parseInt(m[1], 10);
      if (!Number.isNaN(n) && n > maxForPrefix) maxForPrefix = n;
    }
  }

  let seq = maxForPrefix + 1;
  while (true) {
    const candidate = `GM-${prefix}-${String(seq).padStart(3, '0')}`;
    if (!used.has(candidate)) {
      return candidate;
    }
    seq += 1;
  }
}

export function computeEan13CheckDigit(twelveDigits: string): string {
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    const digit = Number(twelveDigits[i]);
    if (Number.isNaN(digit)) return '0';
    sum += i % 2 === 0 ? digit : digit * 3;
  }
  return String((10 - (sum % 10)) % 10);
}

export function isValidEan13(code: string): boolean {
  const clean = normalizeBarcode(code);
  if (!/^\d{13}$/.test(clean)) return false;
  return clean[12] === computeEan13CheckDigit(clean.slice(0, 12));
}

export function detectBarcodeFormat(code: string): BarcodeFormat {
  return isValidEan13(code) ? 'EAN13' : 'CODE128';
}

export function generateNextBarcode(
  existingProducts: Array<{id?: string; barcode?: string | null}>,
  format: BarcodeFormat = 'EAN13',
  excludeId?: string
): string {
  const used = new Set<string>();
  let maxEanSeq = 1000;
  let maxCode128Seq = 0;

  for (const p of existingProducts) {
    if (excludeId && p.id === excludeId) continue;
    const b = normalizeBarcode(p.barcode || '');
    if (!b) continue;
    used.add(b.toUpperCase());

    const eanMatch = b.match(/^2001(\d{8})\d$/);
    if (eanMatch) {
      const n = Number.parseInt(eanMatch[1], 10);
      if (!Number.isNaN(n) && n > maxEanSeq) maxEanSeq = n;
    }
    const c128Match = b.match(/^GM-BC-(\d+)$/i);
    if (c128Match) {
      const n = Number.parseInt(c128Match[1], 10);
      if (!Number.isNaN(n) && n > maxCode128Seq) maxCode128Seq = n;
    }
  }

  if (format === 'CODE128') {
    let seq = maxCode128Seq + 1;
    while (true) {
      const candidate = `GM-BC-${String(seq).padStart(6, '0')}`;
      if (!used.has(candidate.toUpperCase())) return candidate;
      seq += 1;
    }
  }

  let seq = maxEanSeq + 1;
  while (true) {
    const twelve = `2001${String(seq).padStart(8, '0')}`;
    const candidate = `${twelve}${computeEan13CheckDigit(twelve)}`;
    if (!used.has(candidate)) return candidate;
    seq += 1;
  }
}

export function findProductByScanCode<
  T extends {id: string; sku: string; barcode?: string | null; name: string},
>(products: T[], rawInput: string): T | undefined {
  let code = String(rawInput || '').trim();
  if (!code) return undefined;

  if (code.startsWith('{') && code.endsWith('}')) {
    try {
      const parsed = JSON.parse(code) as {barcode?: string; sku?: string};
      if (parsed.barcode) {
        const byQrBarcode = products.find(
          (p) => normalizeBarcode(p.barcode || '').toUpperCase() === normalizeBarcode(parsed.barcode || '').toUpperCase()
        );
        if (byQrBarcode) return byQrBarcode;
      }
      if (parsed.sku) {
        const byQrSku = products.find(
          (p) => normalizeSku(p.sku) === normalizeSku(parsed.sku || '')
        );
        if (byQrSku) return byQrSku;
      }
    } catch {
      // treat as plain scan string
    }
  }

  const upperCode = code.toUpperCase();
  const byBarcode = products.find(
    (p) => normalizeBarcode(p.barcode || '').toUpperCase() === upperCode
  );
  if (byBarcode) return byBarcode;

  return products.find((p) => normalizeSku(p.sku) === upperCode);
}

export function validateProductCodeUniqueness(
  sku: string,
  barcode: string,
  existingProducts: Array<{id?: string; sku?: string | null; barcode?: string | null}>,
  excludeId?: string
): {skuError?: string; barcodeError?: string} {
  const normSku = normalizeSku(sku);
  const normBarcode = normalizeBarcode(barcode).toUpperCase();

  let skuError: string | undefined;
  let barcodeError: string | undefined;

  for (const p of existingProducts) {
    if (excludeId && p.id === excludeId) continue;
    if (!skuError && normSku && normalizeSku(p.sku || '') === normSku) {
      skuError = DUPLICATE_SKU_ERROR;
    }
    if (
      !barcodeError &&
      normBarcode &&
      normalizeBarcode(p.barcode || '').toUpperCase() === normBarcode
    ) {
      barcodeError = DUPLICATE_BARCODE_ERROR;
    }
    if (skuError && barcodeError) break;
  }

  return {skuError, barcodeError};
}
