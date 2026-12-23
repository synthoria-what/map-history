import type { FastifyInstance, FastifyReply } from 'fastify';
import type { RoleGuards } from '../../security/roles.js';
import type { TokenService } from '../../security/token.js';
import { createUserSchema, updateUserSchema, roleSchema, listUsersSchema, ROLE_VALUES } from './admin.schemas.js';
import { AuthError, makeAuthService } from '../auth/auth.service.js';
import { getOverview, searchAdmin } from './overview.js';
import { systemPlaces } from '../places/staticData.js';
import { formatUserPlace } from '../places/places.service.js';
import type { PrismaClient } from '@prisma/client';

type IdParams = { Params: { id: string } };

export async function adminRoutes(
  app: FastifyInstance,
  opts: { prisma: PrismaClient; roles: RoleGuards; tokens: TokenService },
) {
  const { requireAdmin } = opts.roles;
  const { prisma, tokens } = opts;
  const auth = makeAuthService(prisma, tokens);

  app.get('/overview', { preHandler: opts.roles.requireModerator }, async (req) => {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.userId! }, select: { role: true } });
    return getOverview(prisma, user.role === 'admin');
  });

  app.get<{ Querystring: { q?: string } }>('/search', { preHandler: opts.roles.requireModerator }, async (req) => {
    const query = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
    if (!query) return [];
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.userId! }, select: { role: true } });
    return searchAdmin(prisma, query, user.role === 'admin');
  });

  // GET /<apiPrefix>/stats — dashboard numbers for the admin UI.
  app.get('/stats', { preHandler: requireAdmin }, async (req) => {
    const [placesTotal, placesPending, placesApproved, placesRejected, usersTotal, admins, moderators, activeSessions, mySessions, recentPending] =
      await Promise.all([
        prisma.userPlace.count(),
        prisma.userPlace.count({ where: { status: 'pending' } }),
        prisma.userPlace.count({ where: { status: 'approved' } }),
        prisma.userPlace.count({ where: { status: 'rejected' } }),
        prisma.user.count(),
        prisma.user.count({ where: { role: 'admin' } }),
        prisma.user.count({ where: { role: 'moderator' } }),
        prisma.session.count({ where: { revokedAt: null, expiresAt: { gt: new Date() } } }),
        prisma.session.count({ where: { userId: req.userId!, revokedAt: null, expiresAt: { gt: new Date() } } }),
        prisma.userPlace.findMany({
          where: { status: 'pending' },
          orderBy: { createdAt: 'asc' },
          take: 5,
          include: { user: { select: { name: true, email: true } } },
        }),
      ]);

    return {
      places: {
        total: placesTotal,
        pending: placesPending,
        approved: placesApproved,
        rejected: placesRejected,
        publicCount: placesApproved,
        systemCount: systemPlaces.length,
      },
      users: { total: usersTotal, admins, moderators },
      sessions: { activeTotal: activeSessions, myActive: mySessions },
      recentPending: recentPending.map(formatUserPlace),
    };
  });

  // POST /<apiPrefix>/users/:id/revoke-sessions — kill all sessions of a user.
  app.post<IdParams>('/users/:id/revoke-sessions', { preHandler: requireAdmin }, async (req, reply) => {
    const id = parseInt(req.params.id, 10);
    const revoked = await tokens.revokeAllForUser(id);
    return reply.send({ success: true, revoked });
  });

  // GET /<apiPrefix>/users — paginated, searchable user list
  app.get('/users', { preHandler: requireAdmin }, async (req) => {
    const parsed = listUsersSchema.safeParse(req.query);
    if (!parsed.success) {
      return { data: [], total: 0 };
    }
    const { search, role, page, perPage } = parsed.data;

    const where: Record<string, unknown> = {};
    const andConditions: Record<string, unknown>[] = [];

    if (search) {
      for (const word of search.toLowerCase().split(/\s+/).filter(Boolean)) {
        andConditions.push({
          OR: [{ name: { contains: word } }, { email: { contains: word } }],
        });
      }
    }
    if (role && (ROLE_VALUES as readonly string[]).includes(role)) {
      where.role = role;
    }
    if (andConditions.length) where.AND = andConditions;

    const [total, rows] = await Promise.all([
      prisma.user.count({ where: where as never }),
      prisma.user.findMany({
        where: where as never,
        select: { id: true, email: true, name: true, role: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * perPage,
        take: perPage,
      }),
    ]);

    return {
      data: rows.map((u) => ({
        id: u.id,
        email: u.email,
        name: u.name,
        role: u.role,
        created_at: u.createdAt.toISOString(),
      })),
      total,
    };
  });

  app.post('/users', { preHandler: requireAdmin }, async (req, reply) => {
    const parsed = createUserSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
    }
    const { email, password, name, role } = parsed.data;
    try {
      const user = await auth.createUser(email, password, name, role);
      const { createdAt, ...record } = user;
      return reply.status(201).send({ data: { ...record, created_at: createdAt.toISOString() } });
    } catch (error) {
      if (error instanceof AuthError) return reply.status(409).send({ error: error.message });
      throw error;
    }
  });

  // GET /<apiPrefix>/users/:id — single user details for react-admin Edit view
  app.get<IdParams>('/users/:id', { preHandler: requireAdmin }, async (req, reply) => {
    const id = parseInt(req.params.id, 10);
    if (!Number.isSafeInteger(id) || id <= 0) {
      return reply.status(400).send({ error: 'Некорректный ID пользователя' });
    }
    const user = await prisma.user.findUnique({
      where: { id },
      select: { id: true, email: true, name: true, role: true, createdAt: true },
    });
    if (!user) {
      return reply.status(404).send({ error: 'Пользователь не найден' });
    }
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      created_at: user.createdAt.toISOString(),
    };
  });

  // PUT /<apiPrefix>/users/:id/role — change role only
  app.put<IdParams>('/users/:id/role', { preHandler: requireAdmin }, async (req, reply: FastifyReply) => {
    const parsed = roleSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Недопустимая роль' });
    }

    const id = parseInt(req.params.id, 10);
    const result = await prisma.user.updateMany({ where: { id }, data: { role: parsed.data.role } });
    if (result.count === 0) {
      return reply.status(404).send({ error: 'Пользователь не найден' });
    }
    return reply.send({ success: true });
  });

  // PUT /<apiPrefix>/users/:id — full edit (name, email, role)
  app.put<IdParams>('/users/:id', { preHandler: requireAdmin }, async (req, reply: FastifyReply) => {
    const parsed = updateUserSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
    }
    const { name, email, role } = parsed.data;
    const id = parseInt(req.params.id, 10);

    const existing = await prisma.user.findFirst({ where: { email, NOT: { id } } });
    if (existing) {
      return reply.status(400).send({ error: 'Email уже используется' });
    }

    const result = await prisma.user.updateMany({ where: { id }, data: { name, email, role } });
    if (result.count === 0) {
      return reply.status(404).send({ error: 'Пользователь не найден' });
    }

    const user = await prisma.user.findUnique({
      where: { id },
      select: { id: true, email: true, name: true, role: true, createdAt: true },
    });
    return reply.send({
      id: user!.id,
      email: user!.email,
      name: user!.name,
      role: user!.role,
      created_at: user!.createdAt.toISOString(),
    });
  });
}
