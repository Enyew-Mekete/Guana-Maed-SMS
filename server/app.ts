import express from 'express';
import {flushPostgresWrites, initDb} from './db/store.ts';
import {apiRouter} from './routes/index.ts';

/**
 * Express app that serves ONLY the /api routes.
 * Used by the Vercel serverless function (api/index.js).
 * (Local dev/prod still uses ../server.ts, which also serves the frontend.)
 */
let initPromise: Promise<unknown> | null = null;

function keepAliveUntilDone(task: Promise<unknown>): void {
  // Same mechanism as waitUntil() from @vercel/functions, without the dependency.
  const ctx = (globalThis as any)[Symbol.for('@vercel/request-context')]?.get?.();
  const safe = task.catch((err) => console.error('[API] background write failed:', err));
  if (ctx?.waitUntil) ctx.waitUntil(safe);
}

export function createApiApp() {
  const app = express();
  app.use(express.json({limit: '4mb'}));
  app.use(express.urlencoded({extended: true, limit: '4mb'}));

  // Initialise the database once per warm serverless instance.
  app.use(async (_req, res, next) => {
    try {
      initPromise ??= initDb();
      await initPromise;
      next();
    } catch (err) {
      initPromise = null;
      console.error('[API] initDb failed:', err);
      res.status(500).json({error: 'Database initialisation failed'});
    }
  });

  // Each data change triggers a full PostgreSQL sync that can take many seconds.
  // Reply to the browser immediately, but ask Vercel to keep the function alive
  // until the queued writes finish (otherwise the instance freezes mid-write).
  app.use((_req, res, next) => {
    res.on('finish', () => keepAliveUntilDone(flushPostgresWrites()));
    next();
  });

  app.use('/api', apiRouter);
  app.use('/api', (_req, res) => res.status(404).json({error: 'Not found'}));
  return app;
}
