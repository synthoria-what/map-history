import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import type { Env } from './env.js';
import { prismaPlugin } from './plugins/prisma.js';
import { makeTokenService } from './security/token.js';
import { makeAuthGuards } from './security/auth.js';
import { makeRoleGuards } from './security/roles.js';
import { csrfPlugin } from './security/csrf.js';
import {
  deriveAdminPath,
  isValidAdminToken,
  type AdminPath,
} from './security/adminPath.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { placesRoutes, placesModeratorRoutes } from './modules/places/places.routes.js';
import { adminRoutes } from './modules/admin/admin.routes.js';
import { favoritesRoutes } from './modules/favorites/favorites.routes.js';
import { uploadRoutes } from './modules/upload/upload.routes.js';
import { contentPublicRoutes, contentAdminRoutes } from './modules/content/content.routes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

declare module 'fastify' {
  interface FastifyInstance {
    adminPath: AdminPath;
  }
}

// Simple per-IP rate limit for verifying obfuscated admin tokens (stops brute force).
const gateHits = new Map<string, { count: number; windowStart: number }>();
const GATE_WINDOW_MS = 10 * 60 * 1000;
const GATE_MAX_ATTEMPTS = 25;

function buildCorsOrigin(env: Env): boolean | string[] {
  const raw = env.CORS_ORIGIN?.trim();
  if (!raw || raw === '*') {
    // Reflect the requesting Origin so the standalone frontend works from
    // localhost, LAN IPs (192.168.x.x), or custom ports with credentials: true.
    return true;
  }
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Standalone Backend API service (does NOT serve frontend HTML/bundles).
 * The frontend runs as its own independent service on its own port.
 */
export async function buildApp(env: Env) {
  const app = Fastify({
    logger:
      env.NODE_ENV === 'development'
        ? { transport: { target: 'pino-pretty', options: { translateTime: 'HH:MM:ss', ignore: 'pid,hostname' } } }
        : true,
  });

  await app.register(prismaPlugin);
  await app.register(cookie);

  await app.register(cors, {
    origin: buildCorsOrigin(env),
    credentials: true,
    exposedHeaders: ['X-CSRF-Token'],
  });

  // csrfPlugin adds onRequest/preHandler hooks — call it directly (not via
  // register) so the hooks apply to all subsequently-registered routes
  // instead of being encapsulated inside the plugin scope.
  await csrfPlugin(app, { secureCookie: env.COOKIE_SECURE });

  // Serve user-uploaded images
  const uploadsDir = path.join(__dirname, '../../uploads');
  fs.mkdirSync(uploadsDir, { recursive: true });
  await app.register(fastifyStatic, {
    root: uploadsDir,
    prefix: '/uploads/',
  });

  // Always-obfuscated admin UI path & privileged API prefix
  const adminPath = deriveAdminPath(env);
  app.decorate('adminPath', adminPath);

  // Build shared auth/role guards once and inject into route modules.
  const tokens = makeTokenService(env, app.prisma);
  const auth = makeAuthGuards(tokens);
  const roles = makeRoleGuards(app.prisma, auth);

  // --- Service health / root (API-only, never serves frontend HTML) ---
  app.get('/', async () => ({
    service: 'cultural-chelyabinsk-api',
    status: 'ok',
  }));

  app.get('/api/health', async () => ({
    ok: true,
    service: 'cultural-chelyabinsk-api',
  }));

  // --- Public & authenticated user API (/api/*) ---

  // Auth module (already has its own rate limiter hook)
  await app.register(authRoutes, { prefix: '/api/auth', env });

  // Staff-only endpoint so logged-in admins/moderators get the obfuscated admin link
  // in the frontend Topbar without ever exposing it to public visitors.
  app.get('/api/auth/admin-entry', { preHandler: roles.requireModerator }, async () => ({
    path: adminPath.path,
    apiPrefix: adminPath.apiPrefix,
  }));

  // Constant-time token verification used by the standalone frontend SPA
  // to unlock the admin panel only when the caller already knows the secret URL token.
  app.get<{ Params: { token: string } }>('/api/admin-gate/:token', async (req, reply) => {
    const ip = req.ip || 'unknown';
    const now = Date.now();
    let rec = gateHits.get(ip);
    if (!rec || now - rec.windowStart > GATE_WINDOW_MS) {
      rec = { count: 0, windowStart: now };
      gateHits.set(ip, rec);
    }
    rec.count += 1;
    if (rec.count > GATE_MAX_ATTEMPTS) {
      return reply.status(404).send({ error: 'Not found' });
    }

    if (!isValidAdminToken(req.params.token, adminPath.token)) {
      return reply.status(404).send({ error: 'Not found' });
    }

    gateHits.delete(ip);
    return reply.send({
      ok: true,
      path: adminPath.path,
      apiPrefix: adminPath.apiPrefix,
    });
  });

  // Places (public + user places)
  await app.register(placesRoutes, { prefix: '/api', prisma: app.prisma, auth });

  // Favorites
  await app.register(favoritesRoutes, { prefix: '/api', prisma: app.prisma, auth });

  // Upload
  await app.register(uploadRoutes, { prefix: '/api', auth });

  // Public afisha + cultural routes
  await app.register(contentPublicRoutes, { prefix: '/api', prisma: app.prisma });

  // --- Obfuscated Admin & Moderator API (/api/<apiToken>/*) ---
  // Direct requests to /admin, /api/admin/* or /api/moderator/* return 404.
  await app.register(adminRoutes, { prefix: adminPath.apiPrefix, prisma: app.prisma, roles, tokens });
  await app.register(placesModeratorRoutes, { prefix: adminPath.apiPrefix, prisma: app.prisma, roles });
  await app.register(contentAdminRoutes, { prefix: adminPath.apiPrefix, prisma: app.prisma, roles });

  // Everything else (including /admin, /api/admin/*, frontend routes) -> strict JSON 404
  app.setNotFoundHandler((_req, reply) => {
    return reply.status(404).send({ error: 'Not found' });
  });

  return app;
}
