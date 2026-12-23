import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import type { AuthGuards } from '../../security/auth.js';
import type { RoleGuards } from '../../security/roles.js';
import { systemPlaces } from './staticData.js';
import { makePlacesService, formatUserPlace, type PlacesService } from './places.service.js';
import { createPlaceSchema, updatePlaceSchema, moderatorUpdatePlaceSchema, listPlacesSchema } from './places.schemas.js';
import type { PrismaClient } from '@prisma/client';

function parseDbId(id: string): number {
  return parseInt(id.replace('user-', ''), 10);
}

type IdParams = { Params: { id: string } };

export async function placesRoutes(app: FastifyInstance, opts: { prisma: PrismaClient; auth: AuthGuards }) {
  const service: PlacesService = makePlacesService(opts.prisma);
  const { optionalAuth, requireAuth } = opts.auth;

  // GET /api/places — public list: system + approved user places
  app.get('/places', { preHandler: optionalAuth }, async (req) => {
    const { category, search } = req.query as { category?: string; search?: string };

    const userPlaces = await service.getAllApproved();
    let places = [...systemPlaces, ...userPlaces.map(formatUserPlace)];

    if (category && category !== 'all') {
      places = places.filter((p) => p.category === category);
    }
    if (search) {
      const q = search.toLowerCase();
      places = places.filter(
        (p) => p.title.toLowerCase().includes(q) || p.address.toLowerCase().includes(q),
      );
    }
    return places;
  });

  // GET /api/places/:id — single place (system or user-)
  app.get<IdParams>('/places/:id', { preHandler: optionalAuth }, async (req, reply) => {
    const { id } = req.params;

    const systemPlace = systemPlaces.find((p) => p.id === id);
    if (systemPlace) return systemPlace;

    if (id.startsWith('user-')) {
      const dbId = parseDbId(id);
      const userPlace = await service.getById(dbId, req.userId ?? null);
      if (userPlace) return formatUserPlace(userPlace);
    }

    return reply.status(404).send({ error: 'Место не найдено' });
  });

  // POST /api/user-places — create (goes to moderation queue)
  app.post('/user-places', { preHandler: requireAuth }, async (req, reply) => {
    const parsed = createPlaceSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
    }

    try {
      const place = await service.create(req.userId!, parsed.data);
      const full = await service.getById(place.id, req.userId!);
      return reply.send({
        success: true,
        place: formatUserPlace(full!),
        message: full?.status === 'pending' ? 'Метка отправлена на проверку' : undefined,
      });
    } catch (error) {
      req.log.error(error, 'Create place error');
      return reply.status(500).send({ error: 'Ошибка создания метки' });
    }
  });

  // PUT /api/user-places/:id — owner edit (back to moderation)
  app.put<IdParams>('/user-places/:id', { preHandler: requireAuth }, async (req, reply) => {
    const dbId = parseDbId(req.params.id);
    const parsed = updatePlaceSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
    }

    try {
      const ok = await service.update(dbId, req.userId!, parsed.data);
      if (!ok) {
        return reply.status(404).send({ error: 'Метка не найдена или нет прав на редактирование' });
      }
      const place = await service.getById(dbId, req.userId!);
      return reply.send({ success: true, place: formatUserPlace(place!) });
    } catch (error) {
      req.log.error(error, 'Update place error');
      return reply.status(500).send({ error: 'Ошибка обновления метки' });
    }
  });

  // DELETE /api/user-places/:id
  app.delete<IdParams>('/user-places/:id', { preHandler: requireAuth }, async (req, reply) => {
    const dbId = parseDbId(req.params.id);
    try {
      const ok = await service.delete(dbId, req.userId!);
      if (!ok) {
        return reply.status(404).send({ error: 'Метка не найдена или нет прав на удаление' });
      }
      return reply.send({ success: true });
    } catch (error) {
      req.log.error(error, 'Delete place error');
      return reply.status(500).send({ error: 'Ошибка удаления метки' });
    }
  });

  // GET /api/user-places/my — places owned by current user
  app.get('/user-places/my', { preHandler: requireAuth }, async (req) => {
    const places = await service.getByUser(req.userId!);
    return places.map(formatUserPlace);
  });
}

// Moderator routes — mounted exclusively under the obfuscated admin API prefix.
export async function placesModeratorRoutes(
  app: FastifyInstance,
  opts: { prisma: PrismaClient; roles: RoleGuards },
) {
  const service: PlacesService = makePlacesService(opts.prisma);
  const { requireModerator } = opts.roles;

  // --- moderation ---

  // GET /<apiPrefix>/queue — pending places (oldest first)
  app.get('/queue', { preHandler: requireModerator }, async () => {
    const places = await service.findPending();
    return places.map(formatUserPlace);
  });

  // GET /<apiPrefix>/queue/count
  app.get('/queue/count', { preHandler: requireModerator }, async () => {
    const count = await service.countPending();
    return { count };
  });

  // GET /<apiPrefix>/queue/:id
  app.get<IdParams>('/queue/:id', { preHandler: requireModerator }, async (req, reply) => {
    const dbId = parseDbId(req.params.id);
    const place = await service.getByIdAny(dbId);
    if (!place) return reply.status(404).send({ error: 'Метка не найдена' });
    return formatUserPlace(place);
  });

  // POST /<apiPrefix>/queue/:id/approve
  app.post<IdParams>('/queue/:id/approve', { preHandler: requireModerator }, async (req, reply) => {
    const dbId = parseDbId(req.params.id);
    const place = await service.getByIdAny(dbId);
    if (!place) return reply.status(404).send({ error: 'Метка не найдена' });
    await service.setStatus(dbId, 'approved');
    const updated = await service.getByIdAny(dbId);
    return reply.send({ success: true, place: formatUserPlace(updated!) });
  });

  // POST /<apiPrefix>/queue/:id/reject
  app.post<IdParams>('/queue/:id/reject', { preHandler: requireModerator }, async (req, reply) => {
    const dbId = parseDbId(req.params.id);
    const reason = String((req.body as { reason?: string })?.reason || '').trim();
    if (!reason) return reply.status(400).send({ error: 'Укажите причину отклонения' });
    const place = await service.getByIdAny(dbId);
    if (!place) return reply.status(404).send({ error: 'Метка не найдена' });
    await service.setStatus(dbId, 'rejected', reason);
    const updated = await service.getByIdAny(dbId);
    return reply.send({ success: true, place: formatUserPlace(updated!) });
  });

  // GET /<apiPrefix>/places — paginated list for admin UI
  app.get('/places', { preHandler: requireModerator }, async (req) => {
    const query = req.query as Record<string, string>;
    const parsed = listPlacesSchema.safeParse(query);
    if (!parsed.success) {
      return { data: [], total: 0 };
    }
    const { rows, total } = await service.listForModeration(parsed.data);
    return { data: rows.map(formatUserPlace), total };
  });

  app.post('/places', { preHandler: requireModerator }, async (req, reply) => {
    const parsed = createPlaceSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
    }
    const place = await service.create(req.userId!, parsed.data, 'approved');
    return reply.status(201).send({ success: true, place: formatUserPlace(place) });
  });

  // GET /<apiPrefix>/places/:id
  app.get<IdParams>('/places/:id', { preHandler: requireModerator }, async (req, reply) => {
    const dbId = parseDbId(req.params.id);
    const place = await service.getByIdAny(dbId);
    if (!place) return reply.status(404).send({ error: 'Метка не найдена' });
    return formatUserPlace(place);
  });

  // PUT /<apiPrefix>/places/:id — moderator can edit any place (including status & reject reason)
  app.put<IdParams>('/places/:id', { preHandler: requireModerator }, async (req, reply) => {
    const dbId = parseDbId(req.params.id);
    const parsed = moderatorUpdatePlaceSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
    }

    try {
      const place = await service.getByIdAny(dbId);
      if (!place) return reply.status(404).send({ error: 'Метка не найдена' });
      const { status, ...fields } = parsed.data;
      const ok = await service.moderatorUpdate(dbId, place.userId, {
        ...fields,
        status: status === place.status ? undefined : status,
      });
      if (!ok) return reply.status(404).send({ error: 'Метка не найдена' });
      const updated = await service.getByIdAny(dbId);
      return reply.send({ success: true, place: formatUserPlace(updated!) });
    } catch (error) {
      req.log.error(error, 'Moderator update place error');
      return reply.status(500).send({ error: 'Ошибка обновления метки' });
    }
  });

  // DELETE /<apiPrefix>/places/:id
  app.delete<IdParams>('/places/:id', { preHandler: requireModerator }, async (req, reply) => {
    const dbId = parseDbId(req.params.id);
    try {
      const place = await service.getByIdAny(dbId);
      if (!place) return reply.status(404).send({ error: 'Метка не найдена' });
      const ok = await service.delete(dbId, place.userId);
      if (!ok) return reply.status(404).send({ error: 'Метка не найдена' });
      return reply.send({ success: true });
    } catch (error) {
      req.log.error(error, 'Moderator delete place error');
      return reply.status(500).send({ error: 'Ошибка удаления метки' });
    }
  });

}
