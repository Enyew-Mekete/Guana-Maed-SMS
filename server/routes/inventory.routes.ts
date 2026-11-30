import {Router} from 'express';
import type {StockMovement} from '../../src/types/index.ts';
import {addAuditLog, getDb, persist, uid} from '../db/store.ts';
import {
  type AuthedRequest,
  assertBranchAccess,
  parseClientMeta,
  requireAuth,
  requirePermission,
} from '../middleware/auth.ts';
import {adjustProductStock} from '../services/inventoryService.ts';

export const inventoryRouter = Router();

inventoryRouter.post('/inventory/receive', requireAuth, requirePermission('inventory', 'create'), (req: AuthedRequest, res) => {
  const {productId, branchId, quantity, unitCost, receiveType, reference, batchNumber, expiryDate, reason} = req.body;
  if (!productId || !branchId || !quantity || Number(quantity) <= 0) {
    res.status(400).json({error: 'Raw material, branch, and positive quantity are required'});
    return;
  }
  if (!assertBranchAccess(req, res, String(branchId))) return;
  const db = getDb();
  const product = db.products.find((p) => p.id === productId && !p.deletedAt);
  if (!product) {
    res.status(404).json({error: 'Raw material not found'});
    return;
  }
  if (product.isFinishedGood) {
    res.status(400).json({error: 'Only raw materials can be received in Inventory. Manage finished products in Products or Recipes.'});
    return;
  }
  const qty = Number(quantity);
  if (unitCost !== undefined && Number(unitCost) > 0) {
    product.costPrice = Number(unitCost);
  }
  const ref = reference || `GRN-${Date.now().toString().slice(-6)}`;
  const movType = (receiveType || 'GRN_RECEIVE') as StockMovement['type'];
  adjustProductStock({
    product,
    branchId,
    delta: qty,
    type: movType,
    reason: reason || `Stock received (${movType})`,
    reference: ref,
    batchNumber,
    actorId: req.authUser!.id,
    actorName: req.authUser!.fullName,
  });

  if (batchNumber || expiryDate) {
    db.batches.unshift({
      id: uid('batch'),
      productId: product.id,
      branchId,
      batchNumber: batchNumber || `BCH-${Date.now().toString().slice(-6)}`,
      quantity: qty,
      unitCost: product.costPrice,
      receivedAt: new Date().toISOString(),
      expiryDate: expiryDate || null,
      deletedAt: null,
    });
  }

  const branchName = db.branches.find((b) => b.id === branchId)?.name || branchId;
  addAuditLog({
    eventName: 'Stock Received',
    description: `Received ${qty} ${product.unit} of "${product.name}" at "${branchName}" (Ref: ${ref}, Type: ${movType}).`,
    actorId: req.authUser!.id,
    actorName: req.authUser!.fullName,
    action: 'Stock Received (GRN)',
    impactedEntity: product.name,
    module: 'Inventory',
    ...parseClientMeta(req),
  });
  persist();
  res.json({product});
});

inventoryRouter.post('/inventory/out', requireAuth, requirePermission('inventory', 'update'), (req: AuthedRequest, res) => {
  const {productId, branchId, quantity, outType, reason, reference} = req.body;
  if (!productId || !branchId || !quantity || Number(quantity) <= 0) {
    res.status(400).json({error: 'Raw material, branch, and positive quantity are required'});
    return;
  }
  if (!assertBranchAccess(req, res, String(branchId))) return;
  const db = getDb();
  const product = db.products.find((p) => p.id === productId && !p.deletedAt);
  if (!product) {
    res.status(404).json({error: 'Raw material not found'});
    return;
  }
  if (product.isFinishedGood) {
    res.status(400).json({error: 'Only raw materials can be adjusted in Inventory. Manage finished products in Products or Recipes.'});
    return;
  }
  const qty = Number(quantity);
  const available = product.branchStocks[branchId] ?? 0;
  if (available < qty && outType !== 'ADJUSTMENT') {
    res.status(400).json({error: `Insufficient stock at selected branch (available: ${available} ${product.unit})`});
    return;
  }
  const ref = reference || `OUT-${Date.now().toString().slice(-6)}`;
  const movType = (outType || 'INTERNAL_CONSUMPTION') as StockMovement['type'];
  adjustProductStock({
    product,
    branchId,
    delta: -qty,
    type: movType,
    reason: reason || `Stock issued (${movType})`,
    reference: ref,
    actorId: req.authUser!.id,
    actorName: req.authUser!.fullName,
  });

  const branchName = db.branches.find((b) => b.id === branchId)?.name || branchId;
  addAuditLog({
    eventName: 'Stock Issued',
    description: `Issued ${qty} ${product.unit} of "${product.name}" from "${branchName}" (${movType} · Ref: ${ref}${reason ? ` · ${reason}` : ''}).`,
    actorId: req.authUser!.id,
    actorName: req.authUser!.fullName,
    action: 'Stock Issued / Adjusted',
    impactedEntity: product.name,
    module: 'Inventory',
    ...parseClientMeta(req),
  });
  persist();
  res.json({product});
});

inventoryRouter.post('/inventory/transfer', requireAuth, requirePermission('inventory', 'update'), (req: AuthedRequest, res) => {
  const {fromBranchId, toBranchId, productId, quantity, notes} = req.body;
  if (!fromBranchId || !toBranchId || !productId || !quantity || Number(quantity) <= 0) {
    res.status(400).json({error: 'Source branch, target branch, raw material, and quantity required'});
    return;
  }
  if (fromBranchId === toBranchId) {
    res.status(400).json({error: 'Source and destination branches must be different'});
    return;
  }
  if (
    !assertBranchAccess(req, res, String(fromBranchId)) ||
    !assertBranchAccess(req, res, String(toBranchId))
  ) {
    return;
  }
  const db = getDb();
  const product = db.products.find((p) => p.id === productId && !p.deletedAt);
  if (!product) {
    res.status(404).json({error: 'Raw material not found'});
    return;
  }
  if (product.isFinishedGood) {
    res.status(400).json({error: 'Only raw materials currently available in stock can be transferred between stores.'});
    return;
  }
  const qty = Number(quantity);
  const avail = product.branchStocks[fromBranchId] ?? 0;
  if (avail < qty) {
    res.status(400).json({error: `Insufficient stock in source branch (available: ${avail} ${product.unit})`});
    return;
  }
  const code = `TRF-${Date.now().toString().slice(-6)}`;
  adjustProductStock({
    product,
    branchId: fromBranchId,
    delta: -qty,
    type: 'TRANSFER_OUT',
    reason: notes || `Transfer to ${toBranchId}`,
    reference: code,
    actorId: req.authUser!.id,
    actorName: req.authUser!.fullName,
  });
  adjustProductStock({
    product,
    branchId: toBranchId,
    delta: qty,
    type: 'TRANSFER_IN',
    reason: notes || `Transfer from ${fromBranchId}`,
    reference: code,
    actorId: req.authUser!.id,
    actorName: req.authUser!.fullName,
  });

  const transfer = {
    id: uid('trf'),
    transferCode: code,
    fromBranchId,
    toBranchId,
    productId,
    quantity: qty,
    notes: String(notes || ''),
    status: 'COMPLETED' as const,
    createdBy: req.authUser!.fullName,
    createdAt: new Date().toISOString(),
    deletedAt: null,
  };
  db.transfers.unshift(transfer);
  const fromName = db.branches.find((b) => b.id === fromBranchId)?.name || fromBranchId;
  const toName = db.branches.find((b) => b.id === toBranchId)?.name || toBranchId;
  addAuditLog({
    eventName: 'Stock Transfer Completed',
    description: `Transferred ${qty} ${product.unit} of "${product.name}" from "${fromName}" → "${toName}" (${code}).`,
    actorId: req.authUser!.id,
    actorName: req.authUser!.fullName,
    action: 'Branch Stock Transfer',
    impactedEntity: product.name,
    module: 'Inventory',
    ...parseClientMeta(req),
  });
  persist();
  res.status(201).json({transfer, product});
});
