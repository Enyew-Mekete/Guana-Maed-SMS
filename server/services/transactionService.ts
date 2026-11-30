import type {DiscountType, Product, Purchase, PurchaseItem, Recipe, Sale, SaleItem} from '../../src/types/index.ts';
import {
  findDuplicateProductByBarcode,
  findDuplicateProductBySku,
  normalizeBarcode,
  normalizeSku,
  suggestNextUniqueBarcode,
  suggestNextUniqueSku,
} from '../../src/lib/productCodeUtils.ts';
import {getDb, persist, uid} from '../db/store.ts';
import {adjustProductStock} from './inventoryService.ts';
import {recomputeAllocationVariance} from './requisitionService.ts';

function findActiveRecipeForBranch(productId: string, branchId: string): Recipe | undefined {
  const db = getDb();
  const candidates = db.recipes.filter(
    (r) => r.finishedProductId === productId && r.isActive && !r.deletedAt
  );
  const branchSpecific = candidates.find(
    (r) => Array.isArray(r.branchIds) && r.branchIds.length > 0 && r.branchIds.includes(branchId)
  );
  if (branchSpecific) return branchSpecific;
  return candidates.find((r) => !r.branchIds || r.branchIds.length === 0);
}

function normalizeAndValidatePurchaseItem(item: PurchaseItem): PurchaseItem {
  const db = getDb();
  const linkedProd = item.productId
    ? db.products.find((p) => p.id === item.productId && !p.deletedAt)
    : undefined;
  const materialName = String(item.materialName || linkedProd?.name || '').trim();
  if (!materialName) {
    throw new Error('Purchase Material Name is required for every line item');
  }
  const categoryId = String(item.categoryId || linkedProd?.categoryId || '').trim();
  const category = db.categories.find((c) => c.id === categoryId && !c.deletedAt);
  if (!category) {
    throw new Error(`Valid category is required for "${materialName}"`);
  }
  const qty = Number(item.quantity);
  const cost = Number(item.unitCost);
  if (!Number.isFinite(qty) || qty <= 0) {
    throw new Error(`Purchase quantity must be greater than 0 for "${materialName}"`);
  }
  if (!Number.isFinite(cost) || cost < 0) {
    throw new Error(`Unit cost cannot be negative for "${materialName}"`);
  }
  const unit = String(item.unit || linkedProd?.unit || 'KG').trim() || 'KG';
  const cleanSku = item.sku ? normalizeSku(item.sku) : linkedProd?.sku || undefined;
  const cleanBarcode = item.barcode ? normalizeBarcode(item.barcode) : linkedProd?.barcode || undefined;
  const defaultReorder = db.config?.notifications?.defaultReorderLevel ?? 10;
  const reorderLevel =
    item.reorderLevel !== undefined && item.reorderLevel !== null && Number.isFinite(Number(item.reorderLevel))
      ? Math.max(0, Number(item.reorderLevel))
      : linkedProd?.reorderLevel ?? defaultReorder;

  return {
    productId: linkedProd?.id || undefined,
    materialName,
    categoryId: category.id,
    categoryName: category.name,
    sku: cleanSku || undefined,
    barcode: cleanBarcode || undefined,
    unit,
    variant: String(item.variant ?? linkedProd?.variant ?? '').trim(),
    reorderLevel,
    trackExpiry: Boolean(item.trackExpiry ?? linkedProd?.trackExpiry ?? Boolean(item.expiryDate)),
    quantity: Number(qty.toFixed(4)),
    unitCost: Number(cost.toFixed(2)),
    batchNumber: item.batchNumber ? String(item.batchNumber).trim() : undefined,
    expiryDate: item.expiryDate || null,
  };
}

function resolveOrCreateProductForPurchaseItem(item: PurchaseItem, nowIso: string): Product {
  const db = getDb();
  let product = item.productId
    ? db.products.find((p) => p.id === item.productId && !p.deletedAt)
    : undefined;

  const targetName = String(item.materialName || '').trim();
  const normalizedTargetName = targetName.toLowerCase();

  if (!product && item.sku) {
    const bySku = findDuplicateProductBySku(db.products, item.sku);
    if (bySku && (!targetName || bySku.name.trim().toLowerCase() === normalizedTargetName)) {
      product = bySku;
    }
  }

  if (!product && targetName) {
    product = db.products.find(
      (p) =>
        !p.deletedAt &&
        p.name.trim().toLowerCase() === normalizedTargetName &&
        (!item.categoryId || p.categoryId === item.categoryId) &&
        !p.isFinishedGood
    );
  }

  if (!product) {
    const requestedSku = item.sku ? normalizeSku(item.sku) : '';
    const assignedSku =
      requestedSku && !findDuplicateProductBySku(db.products, requestedSku)
        ? requestedSku
        : suggestNextUniqueSku(db.products);
    const requestedBarcode = item.barcode ? normalizeBarcode(item.barcode) : '';
    const assignedBarcode =
      requestedBarcode && !findDuplicateProductByBarcode(db.products, requestedBarcode)
        ? requestedBarcode
        : suggestNextUniqueBarcode(db.products);
    const categoryId =
      item.categoryId ||
      db.categories.find((c) => !c.deletedAt)?.id ||
      'cat-raw';

    product = {
      id: uid('prod'),
      name: targetName || 'Purchased Raw Material',
      sku: assignedSku,
      barcode: assignedBarcode,
      categoryId,
      unit: item.unit || 'KG',
      variant: item.variant || '',
      costPrice: Number(item.unitCost || 0),
      sellingPrice: Number(item.unitCost || 0),
      reorderLevel: item.reorderLevel ?? db.config?.notifications?.defaultReorderLevel ?? 10,
      currentQty: 0,
      branchStocks: {},
      trackExpiry: Boolean(item.trackExpiry || item.expiryDate),
      isFinishedGood: false,
      allowDirectSale: false,
      status: 'ACTIVE',
      createdAt: nowIso,
      updatedAt: nowIso,
      deletedAt: null,
    };
    db.products.unshift(product);
  } else {
    product.costPrice = Number(item.unitCost || 0);
    if (item.categoryId && !product.categoryId) product.categoryId = item.categoryId;
    if (item.unit && !product.unit) product.unit = item.unit;
    if (item.trackExpiry) product.trackExpiry = true;
    product.updatedAt = nowIso;
  }

  item.productId = product.id;
  item.sku = product.sku;
  item.barcode = product.barcode;
  item.materialName = item.materialName || product.name;
  item.categoryId = item.categoryId || product.categoryId;
  item.categoryName =
    db.categories.find((c) => c.id === item.categoryId)?.name || item.categoryName;
  item.unit = item.unit || product.unit;
  return product;
}

export function syncRecipesUsingIngredients(ingredientIds: Set<string>, nowIso: string): void {
  if (ingredientIds.size === 0) return;
  const db = getDb();
  for (const rec of db.recipes) {
    if (rec.deletedAt) continue;
    const usesChanged = rec.ingredients.some((ing) => ingredientIds.has(ing.ingredientId));
    if (!usesChanged) continue;
    const batchCost = rec.ingredients.reduce((sum, ing) => {
      const ingProd = db.products.find((p) => p.id === ing.ingredientId && !p.deletedAt);
      return sum + (Number(ing.quantity) || 0) * (Number(ingProd?.costPrice) || 0);
    }, 0);
    const unitCost = rec.outputYieldQty > 0 ? batchCost / rec.outputYieldQty : 0;
    rec.calculatedBatchCost = Number(batchCost.toFixed(2));
    rec.calculatedUnitCost = Number(unitCost.toFixed(2));
    rec.updatedAt = nowIso;
    const finished = db.products.find((p) => p.id === rec.finishedProductId && !p.deletedAt);
    if (finished) {
      finished.costPrice = Number(unitCost.toFixed(2));
      finished.updatedAt = nowIso;
    }
  }
}

export function computeSaleTotals(params: {
  subtotal: number;
  discountType?: DiscountType;
  discountValue?: number;
  legacyDiscount?: number;
  taxRate?: number;
}): {
  discountType: DiscountType;
  discountValue: number;
  discountAmount: number;
  netSubtotal: number;
  tax: number;
  totalAmount: number;
} {
  const subtotal = Number(params.subtotal.toFixed(2));
  const discountType: DiscountType =
    params.discountType === 'PERCENTAGE' || params.discountType === 'FIXED'
      ? params.discountType
      : 'FIXED';
  const rawVal =
    params.discountValue !== undefined && params.discountValue !== null
      ? Number(params.discountValue)
      : Number(params.legacyDiscount || 0);

  if (!Number.isFinite(rawVal) || rawVal < 0) {
    throw new Error('Discount value cannot be negative');
  }

  let discountAmount = 0;
  if (discountType === 'PERCENTAGE') {
    if (rawVal > 100) {
      throw new Error('Percentage discount cannot exceed 100%');
    }
    discountAmount = Number((subtotal * (rawVal / 100)).toFixed(2));
  } else {
    if (rawVal > subtotal) {
      throw new Error(
        `Fixed discount (${rawVal.toLocaleString()} ETB) cannot exceed order subtotal (${subtotal.toLocaleString()} ETB)`
      );
    }
    discountAmount = Number(rawVal.toFixed(2));
  }

  const netSubtotal = Math.max(0, Number((subtotal - discountAmount).toFixed(2)));
  const tax = Number((netSubtotal * (params.taxRate ?? 0.15)).toFixed(2));
  const totalAmount = Number((netSubtotal + tax).toFixed(2));

  return {
    discountType,
    discountValue: Number(rawVal.toFixed(2)),
    discountAmount,
    netSubtotal,
    tax,
    totalAmount,
  };
}

export function createPurchaseRecord(params: {
  grnNumber: string;
  supplierName: string;
  branchId: string;
  items: PurchaseItem[];
  notes: string;
  purchaseDate?: string;
  asDraft?: boolean;
  attachmentName?: string;
  attachmentDataUrl?: string;
  actorId: string;
  actorName: string;
}): Purchase {
  const db = getDb();
  const normalizedItems = params.items.map(normalizeAndValidatePurchaseItem);
  const totalAmount = normalizedItems.reduce(
    (sum, item) => sum + Number(item.quantity) * Number(item.unitCost),
    0
  );

  const nowIso = new Date().toISOString();
  const purchase: Purchase = {
    id: uid('pur'),
    grnNumber: params.grnNumber,
    supplierName: params.supplierName,
    branchId: params.branchId,
    items: normalizedItems,
    totalAmount: Number(totalAmount.toFixed(2)),
    status: params.asDraft ? 'DRAFT' : 'PENDING_VERIFICATION',
    purchaseDate: params.purchaseDate || nowIso,
    notes: params.notes,
    attachmentName: params.attachmentName,
    attachmentDataUrl: params.attachmentDataUrl,
    createdBy: params.actorName,
    createdAt: nowIso,
    deletedAt: null,
  };

  // Controlled workflow: Purchase intake does NOT register raw materials into Warehouse Stock
  // until Inventory Officer verifies & confirms physical receipt in Stock Receive Queue.
  db.purchases.unshift(purchase);
  persist();
  return purchase;
}

export function submitDraftPurchase(purchaseId: string): Purchase {
  const db = getDb();
  const pur = db.purchases.find((p) => p.id === purchaseId && !p.deletedAt);
  if (!pur) throw new Error('Purchase record not found');
  if (pur.status !== 'DRAFT' && pur.status !== 'REJECTED') {
    throw new Error(`Cannot submit purchase in ${pur.status} status`);
  }
  pur.status = 'PENDING_VERIFICATION';
  pur.rejectedBy = undefined;
  pur.rejectedById = undefined;
  pur.rejectedAt = undefined;
  pur.rejectionReason = undefined;
  persist();
  return pur;
}

export function verifyPurchaseRecord(params: {
  purchaseId: string;
  actorId: string;
  actorName: string;
}): Purchase {
  const db = getDb();
  const pur = db.purchases.find((p) => p.id === params.purchaseId && !p.deletedAt);
  if (!pur) throw new Error('Purchase record not found');
  if (pur.status !== 'PENDING_VERIFICATION') {
    throw new Error(`Only Pending Verification purchases can be verified (current: ${pur.status})`);
  }
  pur.status = 'VERIFIED';
  pur.verifiedById = params.actorId;
  pur.verifiedBy = params.actorName;
  pur.verifiedAt = new Date().toISOString();
  persist();
  return pur;
}

export function rejectPurchaseRecord(params: {
  purchaseId: string;
  reason: string;
  actorId: string;
  actorName: string;
}): Purchase {
  const db = getDb();
  const pur = db.purchases.find((p) => p.id === params.purchaseId && !p.deletedAt);
  if (!pur) throw new Error('Purchase record not found');
  if (pur.status !== 'PENDING_VERIFICATION' && pur.status !== 'VERIFIED') {
    throw new Error(`Cannot reject purchase in ${pur.status} status`);
  }
  const cleanReason = String(params.reason || '').trim();
  if (!cleanReason) {
    throw new Error('Rejection reason is required');
  }
  pur.status = 'REJECTED';
  pur.rejectedById = params.actorId;
  pur.rejectedBy = params.actorName;
  pur.rejectedAt = new Date().toISOString();
  pur.rejectionReason = cleanReason;
  persist();
  return pur;
}

export function confirmPurchaseReceipt(params: {
  purchaseId: string;
  actorId: string;
  actorName: string;
}): Purchase {
  const db = getDb();
  const pur = db.purchases.find((p) => p.id === params.purchaseId && !p.deletedAt);
  if (!pur) throw new Error('Purchase record not found');
  if (pur.status === 'RECEIVED') {
    throw new Error('This purchase receipt has already been confirmed into inventory');
  }
  if (pur.status === 'REJECTED' || pur.status === 'DRAFT') {
    throw new Error(`Cannot confirm stock receipt from ${pur.status} status`);
  }

  const nowIso = new Date().toISOString();
  const touchedIngredientIds = new Set<string>();

  for (const item of pur.items) {
    const product = resolveOrCreateProductForPurchaseItem(item, nowIso);
    touchedIngredientIds.add(product.id);
    adjustProductStock({
      product,
      branchId: pur.branchId,
      delta: item.quantity,
      type: 'PURCHASE_RECEIVE',
      reason: `Verified & received purchase from ${pur.supplierName}`,
      reference: pur.grnNumber,
      batchNumber: item.batchNumber,
      actorId: params.actorId,
      actorName: params.actorName,
    });
    if (item.batchNumber || item.expiryDate) {
      db.batches.unshift({
        id: uid('batch'),
        productId: product.id,
        branchId: pur.branchId,
        batchNumber: item.batchNumber || `BCH-${Date.now().toString().slice(-6)}`,
        quantity: item.quantity,
        unitCost: item.unitCost,
        receivedAt: nowIso,
        expiryDate: item.expiryDate || null,
        deletedAt: null,
      });
    }
  }

  syncRecipesUsingIngredients(touchedIngredientIds, nowIso);

  if (!pur.verifiedBy) {
    pur.verifiedById = params.actorId;
    pur.verifiedBy = params.actorName;
    pur.verifiedAt = nowIso;
  }
  pur.status = 'RECEIVED';
  pur.confirmedById = params.actorId;
  pur.confirmedBy = params.actorName;
  pur.confirmedAt = nowIso;
  persist();
  return pur;
}

export function processPurchaseReceipt(params: {
  grnNumber: string;
  supplierName: string;
  branchId: string;
  items: PurchaseItem[];
  notes: string;
  purchaseDate?: string;
  asDraft?: boolean;
  attachmentName?: string;
  attachmentDataUrl?: string;
  actorId: string;
  actorName: string;
}) {
  return createPurchaseRecord(params);
}

export function updatePurchaseReceipt(params: {
  purchaseId: string;
  supplierName: string;
  branchId: string;
  items: PurchaseItem[];
  notes: string;
  purchaseDate?: string;
  attachmentName?: string;
  attachmentDataUrl?: string;
  actorId: string;
  actorName: string;
}) {
  const db = getDb();
  const pur = db.purchases.find((p) => p.id === params.purchaseId && !p.deletedAt);
  if (!pur) throw new Error('Purchase record not found');

  const normalizedItems = params.items.map(normalizeAndValidatePurchaseItem);

  const prev = {
    supplierName: pur.supplierName,
    branchId: pur.branchId,
    totalAmount: pur.totalAmount,
    notes: pur.notes,
    itemsCount: pur.items.length,
    status: pur.status,
  };

  let totalAmount = 0;
  const nowIso = new Date().toISOString();
  const touchedIngredientIds = new Set<string>();

  if (pur.status === 'RECEIVED') {
    for (const oldItem of pur.items) {
      const product = db.products.find((p) => p.id === oldItem.productId && !p.deletedAt);
      if (!product) continue;
      adjustProductStock({
        product,
        branchId: pur.branchId,
        delta: -oldItem.quantity,
        type: 'ADJUSTMENT',
        reason: `Reversal for purchase edit (${pur.grnNumber})`,
        reference: pur.grnNumber,
        batchNumber: oldItem.batchNumber,
        actorId: params.actorId,
        actorName: params.actorName,
      });
      if (oldItem.batchNumber) {
        const existingBatch = db.batches.find(
          (b) =>
            !b.deletedAt &&
            b.productId === oldItem.productId &&
            b.branchId === pur.branchId &&
            b.batchNumber === oldItem.batchNumber
        );
        if (existingBatch) {
          existingBatch.quantity = Math.max(
            0,
            Number((existingBatch.quantity - oldItem.quantity).toFixed(4))
          );
        }
      }
    }

    for (const item of normalizedItems) {
      const product = resolveOrCreateProductForPurchaseItem(item, nowIso);
      touchedIngredientIds.add(product.id);
      totalAmount += item.quantity * item.unitCost;
      adjustProductStock({
        product,
        branchId: params.branchId,
        delta: item.quantity,
        type: 'PURCHASE_RECEIVE',
        reason: `Edited purchase from ${params.supplierName} (${pur.grnNumber})`,
        reference: pur.grnNumber,
        batchNumber: item.batchNumber,
        actorId: params.actorId,
        actorName: params.actorName,
      });
      if (item.batchNumber || item.expiryDate) {
        const existingBatch = item.batchNumber
          ? db.batches.find(
              (b) =>
                !b.deletedAt &&
                b.productId === product.id &&
                b.branchId === params.branchId &&
                b.batchNumber === item.batchNumber
            )
          : undefined;
        if (existingBatch) {
          existingBatch.quantity = Number((existingBatch.quantity + item.quantity).toFixed(4));
          existingBatch.unitCost = item.unitCost;
          if (item.expiryDate !== undefined) {
            existingBatch.expiryDate = item.expiryDate || null;
          }
        } else {
          db.batches.unshift({
            id: uid('batch'),
            productId: product.id,
            branchId: params.branchId,
            batchNumber: item.batchNumber || `BCH-${Date.now().toString().slice(-6)}`,
            quantity: item.quantity,
            unitCost: item.unitCost,
            receivedAt: nowIso,
            expiryDate: item.expiryDate || null,
            deletedAt: null,
          });
        }
      }
    }
    syncRecipesUsingIngredients(touchedIngredientIds, nowIso);
  } else {
    for (const item of normalizedItems) {
      totalAmount += Number(item.quantity) * Number(item.unitCost);
    }
    // If a verified or rejected purchase is edited by Purchase Officer, return it to Pending Verification
    if (pur.status === 'VERIFIED' || pur.status === 'REJECTED') {
      pur.status = 'PENDING_VERIFICATION';
      pur.verifiedBy = undefined;
      pur.verifiedById = undefined;
      pur.verifiedAt = undefined;
      pur.rejectedBy = undefined;
      pur.rejectedById = undefined;
      pur.rejectedAt = undefined;
      pur.rejectionReason = undefined;
    }
  }

  pur.supplierName = params.supplierName;
  pur.branchId = params.branchId;
  pur.items = normalizedItems;
  pur.totalAmount = Number(totalAmount.toFixed(2));
  pur.notes = params.notes;
  if (params.purchaseDate) {
    pur.purchaseDate = params.purchaseDate;
  }
  if (params.attachmentName !== undefined) {
    pur.attachmentName = params.attachmentName || undefined;
  }
  if (params.attachmentDataUrl !== undefined) {
    pur.attachmentDataUrl = params.attachmentDataUrl || undefined;
  }

  persist();
  return {purchase: pur, prev};
}

export function softDeletePurchaseRecord(params: {
  purchaseId: string;
  actorId: string;
  actorName: string;
}): Purchase {
  const db = getDb();
  const pur = db.purchases.find((p) => p.id === params.purchaseId && !p.deletedAt);
  if (!pur) throw new Error('Purchase record not found');

  if (pur.status === 'RECEIVED') {
    for (const oldItem of pur.items) {
      const product = db.products.find((p) => p.id === oldItem.productId && !p.deletedAt);
      if (!product) continue;
      adjustProductStock({
        product,
        branchId: pur.branchId,
        delta: -oldItem.quantity,
        type: 'ADJUSTMENT',
        reason: `Reversed stock from archived purchase (${pur.grnNumber})`,
        reference: pur.grnNumber,
        batchNumber: oldItem.batchNumber,
        actorId: params.actorId,
        actorName: params.actorName,
      });
      if (oldItem.batchNumber) {
        const existingBatch = db.batches.find(
          (b) =>
            !b.deletedAt &&
            b.productId === oldItem.productId &&
            b.branchId === pur.branchId &&
            b.batchNumber === oldItem.batchNumber
        );
        if (existingBatch) {
          existingBatch.quantity = Math.max(
            0,
            Number((existingBatch.quantity - oldItem.quantity).toFixed(4))
          );
        }
      }
    }
  }

  pur.deletedAt = new Date().toISOString();
  persist();
  return pur;
}

function reverseSaleDeductions(params: {
  sale: Sale;
  reasonPrefix: string;
  actorId: string;
  actorName: string;
}) {
  const db = getDb();
  const {sale} = params;
  for (const oldItem of sale.items) {
    if (oldItem.recipeUsed && oldItem.recipeDeductions?.length) {
      for (const ded of oldItem.recipeDeductions) {
        if (ded.allocationId && ded.allocationDeductedQty && ded.allocationDeductedQty > 0) {
          const alloc = db.allocations.find((a) => a.id === ded.allocationId);
          if (alloc) {
            alloc.usedQty = Math.max(
              0,
              Number((alloc.usedQty - ded.allocationDeductedQty).toFixed(4))
            );
            alloc.usageHistory = alloc.usageHistory.filter((u) => u.saleId !== sale.id);
            recomputeAllocationVariance(alloc);
          }
        }
        const warehouseQty =
          ded.warehouseDeductedQty !== undefined
            ? ded.warehouseDeductedQty
            : ded.allocationId
            ? 0
            : ded.deductedQty;
        if (warehouseQty > 0) {
          const ingProd = db.products.find((p) => p.id === ded.ingredientId && !p.deletedAt);
          if (ingProd) {
            adjustProductStock({
              product: ingProd,
              branchId: sale.branchId,
              delta: warehouseQty,
              type: 'ADJUSTMENT',
              reason: `${params.reasonPrefix} ${sale.invoiceNumber}`,
              reference: sale.invoiceNumber,
              actorId: params.actorId,
              actorName: params.actorName,
            });
          }
        }
      }
    } else {
      const prod = db.products.find((p) => p.id === oldItem.productId && !p.deletedAt);
      if (prod) {
        adjustProductStock({
          product: prod,
          branchId: sale.branchId,
          delta: oldItem.quantity,
          type: 'ADJUSTMENT',
          reason: `${params.reasonPrefix} ${sale.invoiceNumber}`,
          reference: sale.invoiceNumber,
          actorId: params.actorId,
          actorName: params.actorName,
        });
      }
    }
  }
}

export function processSaleTransaction(params: {
  invoiceNumber: string;
  customerName: string;
  branchId: string;
  paymentMethod: 'CASH' | 'TELEBIRR' | 'BANK_TRANSFER' | 'CARD';
  items: Array<{productId: string; quantity: number; unitPrice: number}>;
  discountType?: DiscountType;
  discountValue?: number;
  discount?: number;
  taxRate?: number;
  manualOverride?: boolean;
  salesPersonId?: string;
  actorId: string;
  actorName: string;
}) {
  const db = getDb();
  const sellerId = params.salesPersonId || params.actorId;
  const saleId = uid('sale');
  const nowIso = new Date().toISOString();

  let previewSubtotal = 0;
  const totalQtyByProd = new Map<string, number>();
  for (const line of params.items) {
    previewSubtotal += Number(line.quantity) * Number(line.unitPrice);
    const product = db.products.find((p) => p.id === line.productId && !p.deletedAt);
    if (!product) throw new Error(`Product ${line.productId} not found`);
    const recipe = findActiveRecipeForBranch(product.id, params.branchId);
    if (!recipe && !product.allowDirectSale) {
      throw new Error(
        `"${product.name}" cannot be sold until it is configured by an active recipe for this branch (or marked as a Direct Sale product).`
      );
    }
    if (!recipe && product.allowDirectSale && !params.manualOverride) {
      const availableBranch = Number((product.branchStocks[params.branchId] ?? 0).toFixed(4));
      if (availableBranch <= 0) {
        throw new Error(
          `"${product.name}" is a direct-sale product with 0 branch stock. Inventory Officer must receive stock into this branch before selling.`
        );
      }
    }
    totalQtyByProd.set(
      product.id,
      Number(((totalQtyByProd.get(product.id) || 0) + Number(line.quantity)).toFixed(4))
    );
  }

  if (!params.manualOverride) {
    for (const [prodId, totalQty] of totalQtyByProd.entries()) {
      const product = db.products.find((p) => p.id === prodId && !p.deletedAt);
      if (!product) continue;
      const availableBranch = Number((product.branchStocks[params.branchId] ?? 0).toFixed(4));
      if (availableBranch + 0.0001 < totalQty) {
        const recipe = findActiveRecipeForBranch(product.id, params.branchId);
        throw new Error(
          recipe
            ? `Insufficient prepared stock for ${product.name}: requested ${totalQty} ${product.unit}, available in Products ${availableBranch} ${product.unit}. Prepare more via Recipes -> Produce first.`
            : `Insufficient stock for ${product.name}: requested ${totalQty} ${product.unit}, available in branch stock ${availableBranch} ${product.unit}. Receive stock via Inventory first.`
        );
      }
    }
  }

  // Validate discount before mutating any inventory balances
  const totals = computeSaleTotals({
    subtotal: previewSubtotal,
    discountType: params.discountType,
    discountValue: params.discountValue,
    legacyDiscount: params.discount,
    taxRate: params.taxRate,
  });

  let subtotal = 0;
  let totalCogs = 0;
  const processedItems: SaleItem[] = [];

  for (const line of params.items) {
    const product = db.products.find((p) => p.id === line.productId && !p.deletedAt)!;
    const recipe = findActiveRecipeForBranch(product.id, params.branchId);

    const lineRevenue = line.quantity * line.unitPrice;
    subtotal += lineRevenue;

    let computedUnitCost = 0;
    if (recipe) {
      for (const ing of recipe.ingredients) {
        const ingProd = db.products.find((p) => p.id === ing.ingredientId && !p.deletedAt);
        if (!ingProd) continue;
        computedUnitCost += (ing.quantity / recipe.outputYieldQty) * ingProd.costPrice;
      }
    }

    adjustProductStock({
      product,
      branchId: params.branchId,
      delta: -line.quantity,
      type: 'SALE_OUT',
      reason: params.manualOverride
        ? `Sale (Manual Override) to ${params.customerName}`
        : recipe
        ? `Sale of recipe-prepared product to ${params.customerName}`
        : `Direct POS sale of stocked product to ${params.customerName}`,
      reference: params.invoiceNumber,
      actorId: params.actorId,
      actorName: params.actorName,
    });

    const unitCost = recipe
      ? Number(computedUnitCost.toFixed(2)) || product.costPrice
      : product.costPrice;
    totalCogs += unitCost * line.quantity;
    processedItems.push({
      productId: product.id,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      unitCost,
      recipeUsed: Boolean(recipe),
      recipeDeductions: [],
    });
  }

  const sale: Sale = {
    id: saleId,
    invoiceNumber: params.invoiceNumber,
    customerName: params.customerName || 'Walk-in Guest',
    branchId: params.branchId,
    paymentMethod: params.paymentMethod,
    items: processedItems,
    subtotal: Number(subtotal.toFixed(2)),
    discountType: totals.discountType,
    discountValue: totals.discountValue,
    discountAmount: totals.discountAmount,
    discount: totals.discountAmount,
    tax: totals.tax,
    totalAmount: totals.totalAmount,
    totalCogs: Number(totalCogs.toFixed(2)),
    manualOverride: Boolean(params.manualOverride),
    salesPersonId: sellerId,
    createdBy: params.actorName,
    createdAt: nowIso,
    deletedAt: null,
  };
  db.sales.unshift(sale);
  persist();
  return sale;
}

export function updateSaleTransaction(params: {
  saleId: string;
  customerName: string;
  branchId: string;
  paymentMethod: 'CASH' | 'TELEBIRR' | 'BANK_TRANSFER' | 'CARD';
  items: Array<{productId: string; quantity: number; unitPrice: number}>;
  discountType?: DiscountType;
  discountValue?: number;
  discount?: number;
  taxRate?: number;
  manualOverride?: boolean;
  salesPersonId?: string;
  actorId: string;
  actorName: string;
}) {
  const db = getDb();
  const sale = db.sales.find((s) => s.id === params.saleId && !s.deletedAt);
  if (!sale) throw new Error('Sale order not found');

  const sellerId = params.salesPersonId || sale.salesPersonId || params.actorId;
  const prev = {
    customerName: sale.customerName,
    branchId: sale.branchId,
    paymentMethod: sale.paymentMethod,
    discountType: sale.discountType || 'FIXED',
    discountValue: sale.discountValue ?? sale.discount,
    discount: sale.discount,
    totalAmount: sale.totalAmount,
    manualOverride: sale.manualOverride,
    itemsCount: sale.items.length,
  };

  const restoredWarehouseByProduct = new Map<string, number>();
  const restoredAllocById = new Map<string, number>();
  for (const oldItem of sale.items) {
    if (oldItem.recipeUsed && oldItem.recipeDeductions?.length) {
      for (const ded of oldItem.recipeDeductions) {
        if (ded.allocationId && ded.allocationDeductedQty && ded.allocationDeductedQty > 0) {
          restoredAllocById.set(
            ded.allocationId,
            (restoredAllocById.get(ded.allocationId) || 0) + ded.allocationDeductedQty
          );
        }
        const wQty =
          ded.warehouseDeductedQty !== undefined
            ? ded.warehouseDeductedQty
            : ded.allocationId
            ? 0
            : ded.deductedQty;
        if (wQty > 0) {
          restoredWarehouseByProduct.set(
            ded.ingredientId,
            (restoredWarehouseByProduct.get(ded.ingredientId) || 0) + wQty
          );
        }
      }
    } else {
      restoredWarehouseByProduct.set(
        oldItem.productId,
        (restoredWarehouseByProduct.get(oldItem.productId) || 0) + oldItem.quantity
      );
    }
  }

  const existingProdIds = new Set(sale.items.map((i) => i.productId));
  let previewSubtotal = 0;
  const totalQtyByProd = new Map<string, number>();
  for (const line of params.items) {
    previewSubtotal += Number(line.quantity) * Number(line.unitPrice);
    const product = db.products.find((p) => p.id === line.productId && !p.deletedAt);
    if (!product) throw new Error(`Product ${line.productId} not found`);
    const recipe = findActiveRecipeForBranch(product.id, params.branchId);
    if (!recipe && !product.allowDirectSale && !existingProdIds.has(product.id)) {
      throw new Error(
        `"${product.name}" cannot be sold until it is configured by an active recipe for this branch (or marked as a Direct Sale product).`
      );
    }
    totalQtyByProd.set(
      product.id,
      Number(((totalQtyByProd.get(product.id) || 0) + Number(line.quantity)).toFixed(4))
    );
  }

  if (!params.manualOverride) {
    for (const [prodId, totalQty] of totalQtyByProd.entries()) {
      const product = db.products.find((p) => p.id === prodId && !p.deletedAt);
      if (!product) continue;
      const branchRestored =
        sale.branchId === params.branchId ? restoredWarehouseByProduct.get(product.id) || 0 : 0;
      const effectiveAvailable = (product.branchStocks[params.branchId] ?? 0) + branchRestored;
      if (effectiveAvailable + 0.0001 < totalQty) {
        const recipe = findActiveRecipeForBranch(product.id, params.branchId);
        throw new Error(
          recipe
            ? `Insufficient prepared stock for ${product.name}: requested ${totalQty} ${product.unit}, available in Products ${Number(
                effectiveAvailable.toFixed(3)
              )}. Prepare more via Recipes -> Produce first.`
            : `Insufficient stock for ${product.name}: requested ${totalQty} ${product.unit}, available in branch stock ${Number(
                effectiveAvailable.toFixed(3)
              )}.`
        );
      }
    }
  }

  const totals = computeSaleTotals({
    subtotal: previewSubtotal,
    discountType: params.discountType,
    discountValue: params.discountValue,
    legacyDiscount: params.discount,
    taxRate: params.taxRate,
  });

  reverseSaleDeductions({
    sale,
    reasonPrefix: 'Reversal for edited sale',
    actorId: params.actorId,
    actorName: params.actorName,
  });

  let subtotal = 0;
  let totalCogs = 0;
  const processedItems: SaleItem[] = [];

  for (const line of params.items) {
    const product = db.products.find((p) => p.id === line.productId && !p.deletedAt)!;
    const recipe = findActiveRecipeForBranch(product.id, params.branchId);

    subtotal += line.quantity * line.unitPrice;

    let computedUnitCost = 0;
    if (recipe) {
      for (const ing of recipe.ingredients) {
        const ingProd = db.products.find((p) => p.id === ing.ingredientId && !p.deletedAt);
        if (!ingProd) continue;
        computedUnitCost += (ing.quantity / recipe.outputYieldQty) * ingProd.costPrice;
      }
    }

    adjustProductStock({
      product,
      branchId: params.branchId,
      delta: -line.quantity,
      type: 'SALE_OUT',
      reason: params.manualOverride
        ? `Edited sale (Manual Override) to ${params.customerName}`
        : `Edited sale to ${params.customerName}`,
      reference: sale.invoiceNumber,
      actorId: params.actorId,
      actorName: params.actorName,
    });

    const unitCost = Number(computedUnitCost.toFixed(2)) || product.costPrice;
    totalCogs += unitCost * line.quantity;
    processedItems.push({
      productId: product.id,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      unitCost,
      recipeUsed: Boolean(recipe),
      recipeDeductions: [],
    });
  }

  sale.customerName = params.customerName || 'Walk-in Guest';
  sale.branchId = params.branchId;
  sale.paymentMethod = params.paymentMethod;
  sale.items = processedItems;
  sale.subtotal = Number(subtotal.toFixed(2));
  sale.discountType = totals.discountType;
  sale.discountValue = totals.discountValue;
  sale.discountAmount = totals.discountAmount;
  sale.discount = totals.discountAmount;
  sale.tax = totals.tax;
  sale.totalAmount = totals.totalAmount;
  sale.totalCogs = Number(totalCogs.toFixed(2));
  sale.manualOverride = Boolean(params.manualOverride);
  sale.salesPersonId = sellerId;

  persist();
  return {sale, prev};
}

export function softDeleteSaleTransaction(params: {
  saleId: string;
  actorId: string;
  actorName: string;
}): Sale {
  const db = getDb();
  const sale = db.sales.find((s) => s.id === params.saleId && !s.deletedAt);
  if (!sale) throw new Error('Sale not found');
  reverseSaleDeductions({
    sale,
    reasonPrefix: 'Restored stock from archived sale',
    actorId: params.actorId,
    actorName: params.actorName,
  });
  sale.deletedAt = new Date().toISOString();
  persist();
  return sale;
}
