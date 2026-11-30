import crypto from 'crypto';

let runtimeEphemeralJwtSecret: string | null = null;

export function getJwtSecret(): string {
  const fromEnv = (process.env.JWT_SECRET || process.env.AUTH_SECRET || '').trim();
  if (fromEnv) return fromEnv;
  if (!runtimeEphemeralJwtSecret) {
    runtimeEphemeralJwtSecret = crypto.randomBytes(32).toString('hex');
  }
  return runtimeEphemeralJwtSecret;
}

export function getDatabaseUrl(): string {
  return (process.env.DATABASE_URL || '').trim();
}

export function sanitizePgTarget(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    return `${parsed.hostname}${parsed.pathname}`;
  } catch {
    return 'postgresql-target';
  }
}

export function isPlaceholderDatabaseUrl(rawUrl: string): boolean {
  const lower = rawUrl.toLowerCase();
  return (
    lower.includes('my_password') ||
    lower.includes(':password@localhost') ||
    lower.includes('your_password')
  );
}
