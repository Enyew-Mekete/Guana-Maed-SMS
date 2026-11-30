import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {Pool} from 'pg';
import type {AppDatabase, AuditLog} from '../../src/types/index.ts';
import {
  getDatabaseUrl,
  isPlaceholderDatabaseUrl,
  sanitizePgTarget,
} from '../config/env.ts';
import {runPostgresMigration} from './migrate.ts';
import {syncDatabaseToPostgres} from './pgSync.ts';
import {createSeedDatabase} from './seedData.ts';
import {consolidateActiveAllocations} from '../services/requisitionService.ts';

const DATA_DIR = path.resolve(process.cwd(), 'server', 'data');
const DB_FILE = path.join(DATA_DIR, 'guansa_db.json');

let memoryDb: AppDatabase | null = null;
let pgPool: Pool | null = null;
let activeBackend: 'postgres' | 'local-json' = 'local-json';
let postgresTarget: string | null = null;
let lastPostgresError: string | null = null;
let writeQueue: Promise<void> = Promise.resolve();

function loadLocalJson(): AppDatabase | null {
  if (!fs.existsSync(DB_FILE)) return null;
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf-8');
    return JSON.parse(raw) as AppDatabase;
  } catch (err) {
    console.error('Failed to parse local JSON DB file:', err);
    return null;
  }
}

function writeLocalJson(db: AppDatabase): void {
  // Vercel's filesystem is read-only: skip the local JSON mirror there.
  // (PostgreSQL is the real store in production.)
  if (process.env.VERCEL) return;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, {recursive: true});
    }
    const tmpFile = `${DB_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf-8');
    fs.renameSync(tmpFile, DB_FILE);
  } catch (err) {
    console.warn('[DB] Could not write local JSON mirror:', err instanceof Error ? err.message : err);
  }
}

function enqueuePostgresWrite(snapshot: AppDatabase): void {
  if (!pgPool || activeBackend !== 'postgres') return;
  const poolRef = pgPool;
  const cloned = JSON.parse(JSON.stringify(snapshot)) as AppDatabase;
  writeQueue = writeQueue
    .then(async () => {
      await syncDatabaseToPostgres(poolRef, cloned);
      lastPostgresError = null;
    })
    .catch((err: unknown) => {
      const msg = err instanceof Error ? err.message : String(err);
      lastPostgresError = msg;
      console.error('[DB] PostgreSQL relational sync error:', msg);
    });
}

export async function flushPostgresWrites(): Promise<void> {
  await writeQueue;
}

export function getStorageStatus() {
  const dbUrl = getDatabaseUrl();
  return {
    backend: activeBackend,
    postgresConfigured: Boolean(dbUrl),
    postgresConnected: activeBackend === 'postgres',
    postgresTarget,
    postgresError: lastPostgresError,
  };
}

export function hydrateDatabaseDefaults(db: AppDatabase): AppDatabase {
  if (!Array.isArray(db.requisitions)) db.requisitions = [];
  if (!Array.isArray(db.allocations)) db.allocations = [];

  for (const role of db.roles || []) {
    if (!role.permissions) continue;
    const mods = role.permissions.modules as Record<string, any>;
    if (!mods.requisitions) {
      if (role.id === 'role-super-admin' || role.id === 'role-admin' || role.id === 'role-store-manager') {
        mods.requisitions = {view: true, create: true, update: true, delete: true, export: true};
      } else if (role.id === 'role-inventory-officer') {
        mods.requisitions = {view: true, create: true, update: true, delete: false, export: true};
      } else if (role.id === 'role-sales-manager' || role.id === 'role-sales-person') {
        mods.requisitions = {view: true, create: true, update: false, delete: false, export: true};
      } else if (role.id === 'role-cashier') {
        mods.requisitions = {view: true, create: true, update: false, delete: false, export: false};
      } else if (role.id === 'role-auditor') {
        mods.requisitions = {view: true, create: false, update: false, delete: false, export: true};
      } else {
        const canSell = Boolean(mods.sales?.create);
        const canStock = Boolean(mods.inventory?.update);
        const canReport = Boolean(mods.reports?.view);
        mods.requisitions = {
          view: canSell || canStock || canReport,
          create: canSell || canStock,
          update: canStock,
          delete: false,
          export: canStock || canReport,
        };
      }
    }
    if (role.permissions.special && role.permissions.special.viewAllStockAllocations === undefined) {
      role.permissions.special.viewAllStockAllocations =
        role.id === 'role-super-admin' ||
        role.id === 'role-admin' ||
        role.id === 'role-store-manager' ||
        role.id === 'role-inventory-officer' ||
        role.id === 'role-sales-manager' ||
        role.id === 'role-auditor' ||
        Boolean(mods.inventory?.update || mods.reports?.view);
    }
    if (role.permissions.special && role.permissions.special.manageApprovedRequisitions === undefined) {
      role.permissions.special.manageApprovedRequisitions =
        role.id === 'role-super-admin' || role.name.toLowerCase() === 'super admin';
    }
  }

  for (const user of db.users || []) {
    const userRole = (db.roles || []).find((r) => r.id === user.roleId);
    const isSuper =
      user.roleId === 'role-super-admin' ||
      (userRole?.name || '').trim().toLowerCase() === 'super admin';
    if (!user.branchAccessMode) {
      user.branchAccessMode = isSuper ? 'ALL' : 'SINGLE';
    }
    if (!Array.isArray(user.allowedBranchIds)) {
      user.allowedBranchIds = user.branchId ? [user.branchId] : [];
    }
  }

  if (db.config?.notifications) {
    const n = db.config.notifications;
    if (n.lowStockAlerts === undefined) n.lowStockAlerts = true;
    if (n.outOfStockAlerts === undefined) n.outOfStockAlerts = true;
    if (n.nearExpiryAlerts === undefined) n.nearExpiryAlerts = true;
    if (n.lossVarianceAlerts === undefined) n.lossVarianceAlerts = true;
    if (n.failedLoginAlerts === undefined) n.failedLoginAlerts = true;
    if (n.passwordExpiryAlerts === undefined) n.passwordExpiryAlerts = true;
    if (n.defaultReorderLevel === undefined) n.defaultReorderLevel = 10;
  }

  const rawCatIds = new Set(['cat-raw', 'cat-vegetables', 'cat-meat', 'cat-dry-sweeteners']);
  for (const cat of db.categories || []) {
    if (!cat.categoryType) {
      const isRaw =
        rawCatIds.has(cat.id) ||
        /\b(raw|vegetable|meat|spice|sweetener|grain|flour|oil)\b/i.test(cat.name);
      cat.categoryType = isRaw ? 'RAW_MATERIAL' : 'PRODUCT';
    }
  }
  const defaultProductCategories = [
    {
      id: 'cat-food',
      name: 'Food',
      description: 'Prepared meals, dishes, platters, and culinary menu items.',
      parentId: null,
    },
    {
      id: 'cat-soft-drink',
      name: 'Soft Drink',
      description: 'Carbonated sodas, tonic waters, and bottled soft drinks.',
      parentId: 'cat-beverages',
    },
    {
      id: 'cat-cold-drink',
      name: 'Cold Drink',
      description: 'Iced coffees, smoothies, cold infusions, and chilled drinks.',
      parentId: 'cat-beverages',
    },
    {
      id: 'cat-pizza',
      name: 'Pizza',
      description: 'Artisanal baked pizzas and flatbread specialties.',
      parentId: 'cat-food',
    },
    {
      id: 'cat-burger',
      name: 'Burger',
      description: 'Grilled burgers, sandwiches, and combos.',
      parentId: 'cat-food',
    },
  ];
  for (const defCat of defaultProductCategories) {
    const exists = (db.categories || []).some(
      (c) =>
        !c.deletedAt &&
        (c.id === defCat.id || c.name.trim().toLowerCase() === defCat.name.toLowerCase())
    );
    if (!exists) {
      db.categories.push({
        id: defCat.id,
        name: defCat.name,
        description: defCat.description,
        categoryType: 'PRODUCT',
        parentId:
          defCat.parentId && db.categories.some((c) => c.id === defCat.parentId && !c.deletedAt)
            ? defCat.parentId
            : null,
        status: 'ACTIVE',
        createdAt: new Date().toISOString(),
        deletedAt: null,
      });
    }
  }

  const recipeFinishedProductIds = new Set(
    (db.recipes || []).filter((r) => !r.deletedAt).map((r) => r.finishedProductId)
  );
  for (const prod of db.products || []) {
    if (prod.allowDirectSale === undefined) {
      prod.allowDirectSale = Boolean(prod.isFinishedGood && !recipeFinishedProductIds.has(prod.id));
    }
  }

  for (const pur of db.purchases || []) {
    for (const item of pur.items || []) {
      if (item.productId) {
        const linked = (db.products || []).find((p) => p.id === item.productId);
        if (linked) {
          if (!item.materialName) item.materialName = linked.name;
          if (!item.categoryId) item.categoryId = linked.categoryId;
          if (!item.sku) item.sku = linked.sku;
          if (!item.barcode) item.barcode = linked.barcode;
          if (!item.unit) item.unit = linked.unit;
          if (!item.variant) item.variant = linked.variant;
          if (item.reorderLevel === undefined) item.reorderLevel = linked.reorderLevel;
          if (item.trackExpiry === undefined) item.trackExpiry = linked.trackExpiry;
        }
      }
      if (item.categoryId && !item.categoryName) {
        const cat = (db.categories || []).find((c) => c.id === item.categoryId);
        if (cat) item.categoryName = cat.name;
      }
    }
  }

  for (const rec of db.recipes || []) {
    const batchCost = (rec.ingredients || []).reduce((sum, ing) => {
      const ingProd = (db.products || []).find((p) => p.id === ing.ingredientId);
      return sum + (Number(ing.quantity) || 0) * (Number(ingProd?.costPrice) || 0);
    }, 0);
    const unitCost = rec.outputYieldQty > 0 ? batchCost / rec.outputYieldQty : 0;
    if (rec.calculatedBatchCost === undefined) {
      rec.calculatedBatchCost = Number(batchCost.toFixed(2));
    }
    if (rec.calculatedUnitCost === undefined) {
      rec.calculatedUnitCost = Number(unitCost.toFixed(2));
    }
    if (rec.sellingPrice === undefined) {
      const finished = (db.products || []).find((p) => p.id === rec.finishedProductId);
      rec.sellingPrice = finished ? Number(finished.sellingPrice) : Number(unitCost.toFixed(2));
    }
  }

  consolidateActiveAllocations(db);
  return db;
}

export async function initDb(): Promise<{
  backend: 'postgres' | 'local-json';
  error?: string;
}> {
  const dbUrl = getDatabaseUrl();
  if (dbUrl) {
    postgresTarget = sanitizePgTarget(dbUrl);
    if (isPlaceholderDatabaseUrl(dbUrl)) {
      lastPostgresError =
        'DATABASE_URL in .env still uses a placeholder password. Replace it with your actual Neon PostgreSQL password.';
      console.warn(`[DB] ${lastPostgresError}`);
    } else {
      try {
        const useSsl =
          dbUrl.includes('sslmode=') ||
          dbUrl.includes('neon.tech') ||
          process.env.PGSSLMODE === 'require';

        const pool = new Pool({
          connectionString: dbUrl,
          ssl: useSsl ? {rejectUnauthorized: false} : undefined,
          max: 10,
          idleTimeoutMillis: 30_000,
          connectionTimeoutMillis: 8_000,
        });

        await pool.query('SELECT 1');
        const migrationResult = await runPostgresMigration(pool, hydrateDatabaseDefaults);

        if (pgPool && pgPool !== pool) {
          await pgPool.end().catch(() => undefined);
        }
        pgPool = pool;
        activeBackend = 'postgres';
        lastPostgresError = null;
        memoryDb = migrationResult.db;
        writeLocalJson(memoryDb);

        console.log(
          `[DB] Connected to PostgreSQL (${postgresTarget}) using normalized gm_* tables (source: ${migrationResult.source}, migrated: ${migrationResult.migrated}).`
        );
        return {backend: 'postgres'};
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        lastPostgresError = msg;
        console.error(
          `[DB] Failed to connect to PostgreSQL (${postgresTarget}): ${msg}. Falling back to local JSON store.`
        );
      }
    }
  }

  activeBackend = 'local-json';
  memoryDb = hydrateDatabaseDefaults(loadLocalJson() || createSeedDatabase());
  writeLocalJson(memoryDb);
  return {
    backend: 'local-json',
    error: lastPostgresError || undefined,
  };
}

function ensureLoaded(): AppDatabase {
  if (memoryDb) return hydrateDatabaseDefaults(memoryDb);
  memoryDb = hydrateDatabaseDefaults(loadLocalJson() || createSeedDatabase());
  writeLocalJson(memoryDb);
  return memoryDb;
}

export function getDb(): AppDatabase {
  return ensureLoaded();
}

export function replaceDb(next: AppDatabase): void {
  memoryDb = hydrateDatabaseDefaults(next);
  persist();
}

export function persist(): void {
  if (!memoryDb) return;
  writeLocalJson(memoryDb);
  enqueuePostgresWrite(memoryDb);
}

export function uid(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

export function addAuditLog(params: {
  eventName: string;
  description: string;
  actorId: string;
  actorName: string;
  action: string;
  impactedEntity: string;
  module: string;
  ipAddress?: string;
  deviceInfo?: string;
  browserInfo?: string;
  location?: string;
}): AuditLog {
  const db = getDb();
  const nextSeq = 1001 + db.auditLogs.length;
  const log: AuditLog = {
    id: uid('aud'),
    eventId: `EVT-${nextSeq}`,
    eventName: params.eventName,
    description: params.description,
    actorId: params.actorId,
    actorName: params.actorName,
    action: params.action,
    impactedEntity: params.impactedEntity,
    module: params.module,
    ipAddress: params.ipAddress || '127.0.0.1',
    deviceInfo: params.deviceInfo || 'Workstation',
    browserInfo: params.browserInfo || 'Web Client',
    location: params.location || 'Addis Ababa, ET',
    createdAt: new Date().toISOString(),
  };
  db.auditLogs.unshift(log);
  persist();
  return log;
}
