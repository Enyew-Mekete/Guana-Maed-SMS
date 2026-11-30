import type {Product} from '../types/index.ts';

export function normalizeSku(value: unknown): string {
  return String(value ?? '').trim().toUpperCase();
}

export function normalizeBarcode(value: unknown): string {
  return String(value ?? '').trim().toUpperCase();
}

export function computeEan13CheckDigit(digits12: string): string {
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const digit = Number(digits12[i] || 0);
    sum += i % 2 === 0 ? digit : digit * 3;
  }
  return String((10 - (sum % 10)) % 10);
}

export function findDuplicateProductBySku(
  products: Product[],
  sku: string,
  excludeProductId?: string
): Product | undefined {
  const normalized = normalizeSku(sku);
  if (!normalized) return undefined;
  return products.find(
    (p) =>
      !p.deletedAt &&
      p.id !== excludeProductId &&
      normalizeSku(p.sku) === normalized
  );
}

export function findDuplicateProductByBarcode(
  products: Product[],
  barcode: string,
  excludeProductId?: string
): Product | undefined {
  const normalized = normalizeBarcode(barcode);
  if (!normalized) return undefined;
  return products.find(
    (p) =>
      !p.deletedAt &&
      p.id !== excludeProductId &&
      normalizeBarcode(p.barcode) === normalized
  );
}

export function suggestNextUniqueSku(
  products: Product[],
  extraUsedSkus?: Iterable<string>,
  excludeProductId?: string
): string {
  const used = new Set<string>();
  let maxSeq = 0;

  const inspectSku = (raw: string) => {
    const norm = normalizeSku(raw);
    if (!norm) return;
    used.add(norm);
    const match = norm.match(/^(?:GM-|.*-)(\d+)$/);
    if (match) {
      const seq = Number.parseInt(match[1], 10);
      if (Number.isFinite(seq) && seq > maxSeq && seq < 1_000_000) {
        maxSeq = seq;
      }
    }
  };

  for (const p of products) {
    if (p.deletedAt || p.id === excludeProductId) continue;
    inspectSku(p.sku);
  }
  if (extraUsedSkus) {
    for (const s of extraUsedSkus) {
      inspectSku(s);
    }
  }

  let nextNum = maxSeq + 1;
  while (true) {
    const candidate = `GM-${String(nextNum).padStart(4, '0')}`;
    if (!used.has(candidate)) {
      return candidate;
    }
    nextNum++;
  }
}

export function suggestNextUniqueBarcode(
  products: Product[],
  extraUsedBarcodes?: Iterable<string>,
  excludeProductId?: string
): string {
  const used = new Set<string>();
  let maxSeq = 1000;

  const inspectBarcode = (raw: string) => {
    const norm = normalizeBarcode(raw);
    if (!norm) return;
    used.add(norm);
    const eanMatch = norm.match(/^2001(\d{8})\d?$/);
    if (eanMatch) {
      const seq = Number.parseInt(eanMatch[1], 10);
      if (Number.isFinite(seq) && seq > maxSeq && seq < 99_999_999) {
        maxSeq = seq;
      }
    }
  };

  for (const p of products) {
    if (p.deletedAt || p.id === excludeProductId) continue;
    inspectBarcode(p.barcode);
  }
  if (extraUsedBarcodes) {
    for (const b of extraUsedBarcodes) {
      inspectBarcode(b);
    }
  }

  let nextNum = maxSeq + 1;
  while (true) {
    const base12 = `2001${String(nextNum).padStart(8, '0')}`;
    const candidate = `${base12}${computeEan13CheckDigit(base12)}`;
    if (!used.has(candidate) && !used.has(base12)) {
      return candidate;
    }
    nextNum++;
  }
}
