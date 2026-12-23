import crypto from 'crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

// CSRF protection for cookie-authenticated mutations.
//
// The auth cookie is httpOnly + sameSite=lax. This adds a double-submit layer:
// the server sets a `csrf_token` cookie AND exposes it in the `X-CSRF-Token`
// response header (so separate-port / LAN frontends can always read it).
// Mutating requests must echo it back in the `X-CSRF-Token` request header.

const CSRF_COOKIE = 'csrf_token';
const CSRF_HEADER = 'x-csrf-token';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const EXEMPT_PATHS = new Set(['/api/auth/login', '/api/auth/register']);

// Per-request storage — Fastify decorateRequest shares the reference
// across requests, so we use a WeakMap instead.
const csrfTokens = new WeakMap<FastifyRequest, string>();

function tokensMatch(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

export async function csrfPlugin(app: FastifyInstance, opts: { secureCookie?: boolean } = {}) {
  const secure = Boolean(opts.secureCookie);

  // Issue/refresh the CSRF cookie on every request that doesn't have one.
  app.addHook('onRequest', async (req: FastifyRequest, reply: FastifyReply) => {
    const existing = req.cookies?.[CSRF_COOKIE];
    const token = existing ?? crypto.randomBytes(32).toString('hex');
    csrfTokens.set(req, token);
    reply.header('X-CSRF-Token', token);
    if (!existing) {
      reply.setCookie(CSRF_COOKIE, token, {
        httpOnly: false, // must be readable by JS to echo into the header
        sameSite: 'lax',
        secure,
        path: '/',
      });
    }
  });

  app.addHook('preHandler', async (req: FastifyRequest, reply: FastifyReply) => {
    if (SAFE_METHODS.has(req.method)) return;
    if (EXEMPT_PATHS.has(req.url.split('?')[0] ?? '')) return;

    const headerToken = req.headers[CSRF_HEADER];
    const cookieToken = csrfTokens.get(req);

    if (!headerToken || typeof headerToken !== 'string' || !cookieToken) {
      return reply.status(403).send({ error: 'CSRF token missing' });
    }
    if (!tokensMatch(headerToken, cookieToken)) {
      return reply.status(403).send({ error: 'CSRF token mismatch' });
    }
  });
}
