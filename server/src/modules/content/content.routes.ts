import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import type { RoleGuards } from '../../security/roles.js';
import { routes as staticRoutes, systemPlaces } from '../places/staticData.js';
import { makeContentService } from './content.service.js';
import {
  afishaCreateSchema,
  afishaUpdateSchema,
  routeCreateSchema,
  routeUpdateSchema,
} from './content.schemas.js';

const EVENT_CATEGORIES = new Set([
  'theatre',
  'music',
  'exhibitions',
  'festivals',
  'workshops',
  'tours',
  'other',
]);

const SYSTEM_COORDS = new Map<string, [number, number]>(
  systemPlaces.map((p) => [p.id, p.coords]),
);

function parseAfishaId(raw: string): number | null {
  const cleaned = raw.startsWith('evt-') ? raw.slice(4) : raw;
  if (!/^\d+$/.test(cleaned)) return null;
  const num = parseInt(cleaned, 10);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}

function formatStaticRoute(r: (typeof staticRoutes)[number]) {
  return {
    id: r.id,
    dbId: 0,
    slug: r.id,
    title: r.title,
    audience: r.audience,
    description:
      'Удобный маршрут без длинных переходов: интерактивная площадка на Кировке, семейные настольные игры про Челябинск и творческий мастер-класс в детской библиотеке.',
    duration: r.duration,
    budget: r.budget,
    status: 'published' as const,
    stops: r.stops.map((s) => ({
      num: s.num,
      title: s.title,
      desc: s.desc,
      placeId: s.placeId,
      coords: SYSTEM_COORDS.get(s.placeId) ?? null,
    })),
  };
}

function formatAfisha(e: {
  id: number;
  updatedAt: Date;
  title: string;
  description: string;
  venue: string;
  placeId: string | null;
  category: string;
  price: string;
  image: string | null;
  startsAt: Date;
  status: string;
}) {
  return {
    id: `evt-${e.id}`,
    dbId: e.id,
    updatedAt: e.updatedAt.toISOString(),
    title: e.title,
    description: e.description,
    venue: e.venue,
    placeId: e.placeId,
    category: EVENT_CATEGORIES.has(e.category) ? e.category : 'other',
    categoryName: e.category,
    price: e.price,
    image: e.image,
    date: e.startsAt.toISOString(),
    startsAt: e.startsAt.toISOString(),
    status: e.status,
  };
}

function formatRoute(r: {
  id: number;
  updatedAt: Date;
  slug: string;
  title: string;
  audience: string;
  description: string;
  duration: string;
  budget: string;
  status: string;
  stops: {
    num: number;
    title: string;
    desc: string;
    placeId: string | null;
    lat: number | null;
    lon: number | null;
  }[];
}) {
  return {
    id: r.slug,
    dbId: r.id,
    updatedAt: r.updatedAt.toISOString(),
    slug: r.slug,
    title: r.title,
    audience: r.audience,
    description: r.description,
    duration: r.duration,
    budget: r.budget,
    status: r.status,
    stops: r.stops.map((s) => ({
      num: s.num,
      title: s.title,
      desc: s.desc,
      placeId: s.placeId,
      coords:
        s.lat != null && s.lon != null
          ? ([s.lat, s.lon] as [number, number])
          : s.placeId
            ? (SYSTEM_COORDS.get(s.placeId) ?? null)
            : null,
    })),
  };
}

export async function contentPublicRoutes(
  app: FastifyInstance,
  opts: { prisma: PrismaClient },
) {
  const service = makeContentService(opts.prisma);

  async function resolveRouteRecord(rawId: string) {
    if (/^\d+$/.test(rawId)) {
      return service.getRoute(parseInt(rawId, 10));
    }
    return service.getRouteBySlug(rawId);
  }

  // ---------- public ----------

  // GET /api/afisha — published events, optionally bounded by date range
  app.get('/afisha', async (req) => {
    const q = req.query as { from?: string; to?: string; category?: string };
    const from = q.from ? new Date(q.from) : undefined;
    const to = q.to ? new Date(q.to) : undefined;
    const events = await service.listAfisha({
      status: 'published',
      from: from && !Number.isNaN(+from) ? from : undefined,
      to: to && !Number.isNaN(+to) ? to : undefined,
    });
    const formatted = events.map(formatAfisha);
    if (q.category && q.category !== 'all') {
      return formatted.filter((e) => e.category === q.category);
    }
    return formatted;
  });

  // GET /api/routes — published routes with stops (falls back to static demo route when DB is empty)
  app.get('/routes', async () => {
    const dbRoutes = await service.listRoutes('published');
    if (dbRoutes.length === 0) {
      return staticRoutes.map(formatStaticRoute);
    }
    return dbRoutes.map(formatRoute);
  });

  app.get<{ Params: { id: string } }>('/routes/:id', async (req, reply) => {
    const route = await resolveRouteRecord(req.params.id);
    if (route && route.status === 'published') {
      return formatRoute(route);
    }
    const fallback = staticRoutes.find((r) => r.id === req.params.id);
    if (fallback) {
      return formatStaticRoute(fallback);
    }
    return reply.status(404).send({ error: 'Маршрут не найден' });
  });
}

// Privileged content routes — mounted exclusively under the obfuscated admin API prefix.
export async function contentAdminRoutes(
  app: FastifyInstance,
  opts: { prisma: PrismaClient; roles: RoleGuards },
) {
  const service = makeContentService(opts.prisma);
  const { requireModerator, requireAdmin } = opts.roles;

  async function resolveRouteRecord(rawId: string) {
    if (/^\d+$/.test(rawId)) {
      return service.getRoute(parseInt(rawId, 10));
    }
    return service.getRouteBySlug(rawId);
  }

  // ---------- admin / moderator ----------

  // Afisha CRUD
  app.get('/afisha', { preHandler: requireModerator }, async () => {
    const events = await service.listAfisha();
    return events.map(formatAfisha);
  });

  app.get<{ Params: { id: string } }>(
    '/afisha/:id',
    { preHandler: requireModerator },
    async (req, reply) => {
      const id = parseAfishaId(req.params.id);
      if (!id) return reply.status(400).send({ error: 'Некорректный id' });
      const event = await service.getAfisha(id);
      if (!event) return reply.status(404).send({ error: 'Событие не найдено' });
      return formatAfisha(event);
    },
  );

  app.post('/afisha', { preHandler: requireModerator }, async (req, reply) => {
    const parsed = afishaCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply
        .status(400)
        .send({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
    }
    const d = parsed.data;
    const startsAt = new Date(d.startsAt);
    if (Number.isNaN(startsAt.getTime())) {
      return reply.status(400).send({ error: 'Некорректный формат даты и времени' });
    }
    try {
      const created = await service.createAfisha({
        title: d.title,
        description: d.description,
        venue: d.venue,
        placeId: d.placeId ?? null,
        category: d.category,
        price: d.price,
        image: d.image ?? null,
        startsAt,
        status: d.status,
      });
      return reply.send({ success: true, event: formatAfisha(created) });
    } catch (error) {
      req.log.error(error, 'Create afisha event error');
      return reply.status(500).send({ error: 'Ошибка создания события' });
    }
  });

  app.put<{ Params: { id: string } }>(
    '/afisha/:id',
    { preHandler: requireModerator },
    async (req, reply) => {
      const id = parseAfishaId(req.params.id);
      if (!id) return reply.status(400).send({ error: 'Некорректный id' });
      const parsed = afishaUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply
          .status(400)
          .send({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
      }
      const d = parsed.data;
      const startsAt = d.startsAt !== undefined ? new Date(d.startsAt) : undefined;
      if (startsAt && Number.isNaN(startsAt.getTime())) {
        return reply.status(400).send({ error: 'Некорректный формат даты и времени' });
      }
      try {
        const existing = await service.getAfisha(id);
        if (!existing) return reply.status(404).send({ error: 'Событие не найдено' });
        const updated = await service.updateAfisha(id, {
          ...(d.title !== undefined ? { title: d.title } : {}),
          ...(d.description !== undefined ? { description: d.description } : {}),
          ...(d.venue !== undefined ? { venue: d.venue } : {}),
          ...(d.placeId !== undefined ? { placeId: d.placeId } : {}),
          ...(d.category !== undefined ? { category: d.category } : {}),
          ...(d.price !== undefined ? { price: d.price } : {}),
          ...(d.image !== undefined ? { image: d.image } : {}),
          ...(startsAt !== undefined ? { startsAt } : {}),
          ...(d.status !== undefined ? { status: d.status } : {}),
        });
        return reply.send({ success: true, event: formatAfisha(updated) });
      } catch (error) {
        req.log.error(error, 'Update afisha event error');
        return reply.status(500).send({ error: 'Ошибка обновления события' });
      }
    },
  );

  app.delete<{ Params: { id: string } }>(
    '/afisha/:id',
    { preHandler: requireAdmin },
    async (req, reply) => {
      const id = parseAfishaId(req.params.id);
      if (!id) return reply.status(400).send({ error: 'Некорректный id' });
      try {
        const existing = await service.getAfisha(id);
        if (!existing) return reply.status(404).send({ error: 'Событие не найдено' });
        await service.deleteAfisha(id);
        return reply.send({ success: true });
      } catch (error) {
        req.log.error(error, 'Delete afisha event error');
        return reply.status(500).send({ error: 'Ошибка удаления события' });
      }
    },
  );

  // Routes CRUD
  app.get('/routes', { preHandler: requireModerator }, async () => {
    const routes = await service.listRoutesAdmin();
    return routes.map(formatRoute);
  });

  app.get<{ Params: { id: string } }>(
    '/routes/:id',
    { preHandler: requireModerator },
    async (req, reply) => {
      const route = await resolveRouteRecord(req.params.id);
      if (!route) return reply.status(404).send({ error: 'Маршрут не найден' });
      return formatRoute(route);
    },
  );

  app.post('/routes', { preHandler: requireModerator }, async (req, reply) => {
    const parsed = routeCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply
        .status(400)
        .send({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
    }
    const d = parsed.data;
    try {
      const created = await service.createRoute({
        slug: d.slug ?? `route-${randomUUID()}`,
        title: d.title,
        audience: d.audience,
        description: d.description,
        duration: d.duration,
        budget: d.budget,
        status: d.status,
        stops: d.stops.map((s) => ({
          title: s.title,
          desc: s.desc,
          placeId: s.placeId ?? null,
          lat: s.lat ?? null,
          lon: s.lon ?? null,
        })),
      });
      return reply.send({ success: true, route: formatRoute(created) });
    } catch (error) {
      req.log.error(error, 'Create route error');
      if ((error as { code?: string }).code === 'P2002') {
        return reply.status(409).send({ error: 'Маршрут с таким slug уже существует' });
      }
      return reply.status(500).send({ error: 'Ошибка создания маршрута' });
    }
  });

  app.put<{ Params: { id: string } }>(
    '/routes/:id',
    { preHandler: requireModerator },
    async (req, reply) => {
      const existing = await resolveRouteRecord(req.params.id);
      if (!existing) return reply.status(404).send({ error: 'Маршрут не найден' });
      const parsed = routeUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply
          .status(400)
          .send({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
      }
      const d = parsed.data;
      try {
        const updated = await service.updateRoute(
          existing.id,
          {
            ...(d.slug !== undefined ? { slug: d.slug } : {}),
            ...(d.title !== undefined ? { title: d.title } : {}),
            ...(d.audience !== undefined ? { audience: d.audience } : {}),
            ...(d.description !== undefined ? { description: d.description } : {}),
            ...(d.duration !== undefined ? { duration: d.duration } : {}),
            ...(d.budget !== undefined ? { budget: d.budget } : {}),
            ...(d.status !== undefined ? { status: d.status } : {}),
          },
          d.stops?.map((s) => ({
            title: s.title,
            desc: s.desc,
            placeId: s.placeId ?? null,
            lat: s.lat ?? null,
            lon: s.lon ?? null,
          })),
        );
        return reply.send({ success: true, route: formatRoute(updated) });
      } catch (error) {
        req.log.error(error, 'Update route error');
        if ((error as { code?: string }).code === 'P2002') {
          return reply.status(409).send({ error: 'Маршрут с таким slug уже существует' });
        }
        return reply.status(500).send({ error: 'Ошибка обновления маршрута' });
      }
    },
  );

  app.delete<{ Params: { id: string } }>(
    '/routes/:id',
    { preHandler: requireAdmin },
    async (req, reply) => {
      const existing = await resolveRouteRecord(req.params.id);
      if (!existing) return reply.status(404).send({ error: 'Маршрут не найден' });
      try {
        await service.deleteRoute(existing.id);
        return reply.send({ success: true });
      } catch (error) {
        req.log.error(error, 'Delete route error');
        return reply.status(500).send({ error: 'Ошибка удаления маршрута' });
      }
    },
  );
}
