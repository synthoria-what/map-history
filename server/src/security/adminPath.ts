import crypto from 'crypto';
import type { Env } from '../env.js';

// Obfuscated admin UI and API endpoints.
//
// Instead of `/admin/...` or `/api/admin/...`, the entire admin entry segment
// is replaced by an HMAC-SHA256 derived 24-hex token:
//   UI:  /<uiToken>/users, /<uiToken>/afisha, /<uiToken>/routes, ...
//   API: /api/<apiToken>/users, /api/<apiToken>/afisha, /api/<apiToken>/routes, ...
//
// Direct requests to /admin, /api/admin/*, or /api/moderator/* return 404.
// If ADMIN_PATH_SECRET is not set in .env, a fresh random secret is generated per boot.

const UI_TOKEN_LEN = 24; // 96 bits of entropy
const API_TOKEN_LEN = 20; // 80 bits of entropy
const HEX_SEGMENT_RE = /^\/[a-f0-9]{24}(?:\/|$)/i;

export interface AdminPath {
  /** Root browser path staff should visit, e.g. /a1b2c3... */
  path: string;
  /** The 24-hex UI segment */
  token: string;
  /** Obfuscated API prefix for all admin/moderator endpoints, e.g. /api/d4e5f6... */
  apiPrefix: string;
  /** The 20-hex API segment */
  apiToken: string;
  /** True when derived from a per-boot random secret instead of ADMIN_PATH_SECRET */
  ephemeral: boolean;
}

export function deriveAdminPath(env: Env): AdminPath {
  const ephemeral = !env.ADMIN_PATH_SECRET;
  const secret = env.ADMIN_PATH_SECRET ?? crypto.randomBytes(32).toString('hex');

  const uiDigest = crypto
    .createHmac('sha256', secret)
    .update('chelyabinsk-admin-ui-path-v3')
    .digest('hex');

  const apiDigest = crypto
    .createHmac('sha256', secret)
    .update('chelyabinsk-admin-api-prefix-v3')
    .digest('hex');

  const token = uiDigest.slice(0, UI_TOKEN_LEN);
  const apiToken = apiDigest.slice(0, API_TOKEN_LEN);

  return {
    path: `/${token}`,
    token,
    apiPrefix: `/api/${apiToken}`,
    apiToken,
    ephemeral,
  };
}

export function isValidAdminToken(candidate: string, expected: string): boolean {
  if (!candidate || candidate.length !== expected.length) return false;
  const a = Buffer.from(candidate);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function isAdminUrlPath(pathname: string, adminPath: AdminPath): boolean {
  const clean = pathname.split('?')[0] ?? '';
  return clean === adminPath.path || clean.startsWith(`${adminPath.path}/`);
}

export function looksLikeObfuscatedAdminPath(pathname: string): boolean {
  const clean = pathname.split('?')[0] ?? '';
  return HEX_SEGMENT_RE.test(clean);
}
