import type {
  AlertNotification,
  MovementType,
  Product,
} from '../../src/types/index.ts';
import {getDb, uid} from '../db/store.ts';

export function pushAlert(alert: Omit<AlertNotification, 'id' | 'isRead' | 'createdAt'>): void {
  const db = getDb();
  if (db.config?.notifications?.dashboardAlerts === false) return;
  const duplicate = db.alerts.find(
    (a) =>
      !a.isRead &&
      a.type === alert.type &&
      a.productId === alert.productId &&
      (a.branchId || '') === (alert.branchId || '') &&
      a.title === alert.title
  );
  if (duplicate) return;
  db.alerts.unshift({
    ...alert,
    id: uid('alt'),
    isRead: false,
    createdAt: new Date().toISOString(),
  });
}

export function evaluateProductAlerts(product: Product, targetBranchId?: string): void {
  const db = getDb();
  if (product.deletedAt) return;
  const notif = db.config?.notifications || ({} as any);
  const branchIds = targetBranchId
    ? [targetBranchId]
    : Object.keys(product.branchStocks || {});

  for (const bid of branchIds) {
    if (
      !targetBranchId &&
      !Object.prototype.hasOwnProperty.call(product.branchStocks || {}, bid)
    ) {
      continue;
    }
    const qty = product.branchStocks?.[bid] ?? 0;
    const brName = db.branches.find((b) => b.id === bid && !b.deletedAt)?.name || bid;
    if (qty <= 0) {
      if (notif.outOfStockAlerts !== false) {
        pushAlert({
          type: 'OUT_OF_STOCK',
          severity: 'CRITICAL',
          title: `Out of Stock (${brName}): ${product.name}`,
          message: `${product.name} (${product.sku}) has reached 0 ${product.unit} at ${brName}.${notif.autoReorderTrigger !== false ? ' Auto-reorder trigger activated.' : ''}`,
          productId: product.id,
          branchId: bid,
        });
      }
    } else if (qty <= product.reorderLevel) {
      if (notif.lowStockAlerts !== false) {
        pushAlert({
          type: notif.autoReorderTrigger !== false ? 'REORDER_TRIGGER' : 'LOW_STOCK',
          severity: 'WARNING',
          title: `Low Stock Alert (${brName}): ${product.name}`,
          message: `Branch quantity at ${brName} (${Number(qty.toFixed(3))} ${product.unit}) is at or below reorder threshold (${product.reorderLevel} ${product.unit}).`,
          productId: product.id,
          branchId: bid,
        });
      }
    }
  }
}

export function adjustProductStock(params: {
  product: Product;
  branchId: string;
  delta: number;
  type: MovementType;
  reason: string;
  reference: string;
  batchNumber?: string;
  actorId: string;
  actorName: string;
}): void {
  const db = getDb();
  const {product, branchId, delta} = params;
  const currentBranchQty = product.branchStocks[branchId] ?? 0;
  product.branchStocks[branchId] = Number((currentBranchQty + delta).toFixed(4));
  const totalBranchSum = Object.values(product.branchStocks).reduce((acc, v) => acc + v, 0);
  product.currentQty = Number(totalBranchSum.toFixed(4));
  product.updatedAt = new Date().toISOString();

  db.movements.unshift({
    id: uid('mov'),
    productId: product.id,
    branchId,
    type: params.type,
    reason: params.reason,
    quantity: Number(delta.toFixed(4)),
    balanceAfter: product.currentQty,
    reference: params.reference,
    batchNumber: params.batchNumber,
    actorId: params.actorId,
    actorName: params.actorName,
    createdAt: new Date().toISOString(),
  });

  evaluateProductAlerts(product, branchId);
}
