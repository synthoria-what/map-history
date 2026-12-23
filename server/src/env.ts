import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load server/.env automatically if present (without overwriting already-set env vars).
function loadDotEnvIfPresent() {
  const candidates = [
    path.resolve(process.cwd(), '.env'),
    path.resolve(__dirname, '../.env'),
    path.resolve(__dirname, '../../.env'),
  ];

  for (const filePath of candidates) {
    if (!fs.existsSync(filePath)) continue;
    const raw = fs.readFileSync(filePath, 'utf-8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (process.env[key] === undefined) {
        process.env[key] = val;
      }
    }
    break;
  }
}

const optionalNonEmpty = (minLen = 1) =>
  z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.string().min(minLen).optional(),
  );

// Fails fast on startup rather than silently falling back to an insecure default.
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  HOST: z
    .preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), z.string().optional())
    .default('0.0.0.0'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be set to a long random value'),
  // Comma-separated list of allowed frontend origins (e.g. "http://localhost:5173,http://192.168.1.10:5173").
  // Leave empty or "*" to reflect the requesting Origin (convenient for LAN / multi-machine dev).
  CORS_ORIGIN: optionalNonEmpty(1),
  // Public URL where the standalone frontend service runs (used for printing the admin link).
  FRONTEND_URL: z
    .preprocess(
      (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
      z.string().url().optional(),
    )
    .default('http://localhost:5173'),
  // Set COOKIE_SECURE=true only when serving over HTTPS.
  COOKIE_SECURE: z
    .preprocess((v) => String(v ?? '').toLowerCase() === 'true', z.boolean())
    .default(false),
  // Secret seed for obfuscated admin UI & API endpoints. When omitted, a fresh
  // cryptographically random secret is generated for the current server run.
  ADMIN_PATH_SECRET: optionalNonEmpty(16),
  // Bootstrap admin account created automatically on startup.
  ADMIN_EMAIL: z
    .preprocess(
      (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
      z.string().email().optional(),
    )
    .default('admin@chelyabinsk2027.local'),
  ADMIN_NAME: z
    .preprocess(
      (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
      z.string().min(1).max(100).optional(),
    )
    .default('Администратор'),
  ADMIN_PASSWORD: optionalNonEmpty(8),
  ADMIN_RESET_PASSWORD: z
    .preprocess((v) => String(v ?? '').toLowerCase() === 'true', z.boolean())
    .default(false),
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(): Env {
  loadDotEnvIfPresent();
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    console.error('Invalid environment configuration:');
    for (const issue of parsed.error.issues) {
      console.error(`  - ${issue.path.join('.')}: ${issue.message}`);
    }
    process.exit(1);
  }
  return parsed.data;
}
