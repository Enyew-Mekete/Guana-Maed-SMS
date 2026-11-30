import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import {pathToFileURL} from 'url';
import {Pool} from 'pg';
import type {AppDatabase} from '../../src/types/index.ts';
import {getDatabaseUrl, isPlaceholderDatabaseUrl, sanitizePgTarget} from '../config/env.ts';
import {ensureRelationalSchema} from './schema.ts';
import {
  hasRelationalData,
  loadDatabaseFromPostgres,
  loadLegacyJsonbState,
  syncDatabaseToPostgres,
} from './pgSync.ts';
import {createSeedDatabase} from './seedData.ts';

const DB_FILE = path.resolve(process.cwd(), 'server', 'data', 'guansa_db.json');

function loadLocalJsonSnapshot(): AppDatabase | null {
  if (!fs.existsSync(DB_FILE)) return null;
  try {
    return JSON.parse(fs.readFileSync(DB_FILE, 'utf-8')) as AppDatabase;
  } catch {
    return null;
  }
}

export async function runPostgresMigration(
  pool: Pool,
  hydrateFn?: (db: AppDatabase) => AppDatabase
): Promise<{
  migrated: boolean;
  source: 'relational-tables' | 'legacy-jsonb' | 'local-json' | 'seed';
  db: AppDatabase;
}> {
  await ensureRelationalSchema(pool);

  const alreadyPopulated = await hasRelationalData(pool);
  if (alreadyPopulated) {
    const loaded = await loadDatabaseFromPostgres(pool);
    const hydrated = hydrateFn ? hydrateFn(loaded) : loaded;
    return {migrated: false, source: 'relational-tables', db: hydrated};
  }

  const legacyState = await loadLegacyJsonbState(pool);
  if (legacyState) {
    const hydrated = hydrateFn ? hydrateFn(legacyState) : legacyState;
    await syncDatabaseToPostgres(pool, hydrated);
    return {migrated: true, source: 'legacy-jsonb', db: hydrated};
  }

  const localSnapshot = loadLocalJsonSnapshot();
  if (localSnapshot) {
    const hydrated = hydrateFn ? hydrateFn(localSnapshot) : localSnapshot;
    await syncDatabaseToPostgres(pool, hydrated);
    return {migrated: true, source: 'local-json', db: hydrated};
  }

  const seed = createSeedDatabase();
  const hydrated = hydrateFn ? hydrateFn(seed) : seed;
  await syncDatabaseToPostgres(pool, hydrated);
  return {migrated: true, source: 'seed', db: hydrated};
}

async function runCli() {
  const dbUrl = getDatabaseUrl();
  if (!dbUrl || isPlaceholderDatabaseUrl(dbUrl)) {
    console.error('[Migrate] Valid DATABASE_URL is required in .env to run PostgreSQL migration.');
    process.exit(1);
  }
  const useSsl =
    dbUrl.includes('sslmode=') ||
    dbUrl.includes('neon.tech') ||
    process.env.PGSSLMODE === 'require';

  const pool = new Pool({
    connectionString: dbUrl,
    ssl: useSsl ? {rejectUnauthorized: false} : undefined,
    max: 5,
    connectionTimeoutMillis: 10_000,
  });

  try {
    console.log(`[Migrate] Connecting to ${sanitizePgTarget(dbUrl)}...`);
    await pool.query('SELECT 1');
    const result = await runPostgresMigration(pool);
    console.log(
      `[Migrate] Complete (source=${result.source}, migrated=${result.migrated}). Tables ready: ` +
        `${result.db.users.length} users, ${result.db.roles.length} roles, ` +
        `${result.db.categories.length} categories, ${result.db.products.length} products, ` +
        `${result.db.purchases.length} purchases, ${result.db.sales.length} sales, ` +
        `${result.db.auditLogs.length} audit logs.`
    );
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli().catch((err) => {
    console.error('[Migrate] Failed:', err);
    process.exit(1);
  });
}
