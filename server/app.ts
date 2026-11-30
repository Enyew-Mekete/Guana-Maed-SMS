import express from 'express';
import {flushPostgresWrites, initDb} from './db/store.ts';
import {apiRouter} from './routes/index.ts';

/**
 * Express app that serves ONLY the /api routes.
 * Used by the Vercel serverless function (api/index.js).
 * (Local dev/prod still uses ../server.ts, which also serves the frontend.)
 */
let initPromise: Promise<unknown> | null = null;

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

  // Serverless functions freeze right after the response is sent, so make sure
  // queued PostgreSQL writes are finished BEFORE the response goes out.
  app.use((_req, res, next) => {
    const end = res.end.bind(res) as (...args: unknown[]) => unknown;
    (res as any).end = (...args: unknown[]) => {
      flushPostgresWrites().finally(() => end(...args));
      return res;
    };
    next();
  });

  app.use('/api', apiRouter);
  app.use('/api', (_req, res) => res.status(404).json({error: 'Not found'}));
  return app;
}
