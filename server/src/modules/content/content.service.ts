import type { PrismaClient } from '@prisma/client';

export function makeContentService(prisma: PrismaClient) {
  return {
    // --- afisha ---

    async listAfisha(opts: { status?: 'draft' | 'published'; from?: Date; to?: Date } = {}) {
      const where: Record<string, unknown> = {};
      if (opts.status) where.status = opts.status;
      if (opts.from || opts.to) {
        where.startsAt = {
          ...(opts.from ? { gte: opts.from } : {}),
          ...(opts.to ? { lte: opts.to } : {}),
        };
      }
      return prisma.afishaEvent.findMany({
        where: where as never,
        orderBy: { startsAt: 'asc' },
      });
    },

    async getAfisha(id: number) {
      return prisma.afishaEvent.findUnique({ where: { id } });
    },

    async createAfisha(data: {
      title: string;
      description: string;
      venue: string;
      placeId?: string | null;
      category: string;
      price: string;
      image?: string | null;
      startsAt: Date;
      status: 'draft' | 'published';
    }) {
      return prisma.afishaEvent.create({ data });
    },

    async updateAfisha(id: number, data: Partial<Parameters<typeof prisma.afishaEvent.update>[0]['data']>) {
      return prisma.afishaEvent.update({ where: { id }, data });
    },

    async deleteAfisha(id: number) {
      return prisma.afishaEvent.delete({ where: { id } });
    },

    // --- cultural routes ---

    async listRoutes(status?: 'draft' | 'published') {
      return prisma.culturalRoute.findMany({
        where: status ? { status } : {},
        orderBy: { createdAt: 'desc' },
        include: { stops: { orderBy: { num: 'asc' } } },
      });
    },

    async listRoutesAdmin() {
      return prisma.culturalRoute.findMany({
        orderBy: { createdAt: 'desc' },
        include: { stops: { orderBy: { num: 'asc' } } },
      });
    },

    async getRoute(id: number) {
      return prisma.culturalRoute.findUnique({
        where: { id },
        include: { stops: { orderBy: { num: 'asc' } } },
      });
    },

    async getRouteBySlug(slug: string) {
      return prisma.culturalRoute.findUnique({
        where: { slug },
        include: { stops: { orderBy: { num: 'asc' } } },
      });
    },

    async createRoute(data: {
      slug: string;
      title: string;
      audience: string;
      description: string;
      duration: string;
      budget: string;
      status: 'draft' | 'published';
      stops: {
        title: string;
        desc: string;
        placeId?: string | null;
        lat?: number | null;
        lon?: number | null;
      }[];
    }) {
      const { stops, ...routeData } = data;
      return prisma.culturalRoute.create({
        data: {
          ...routeData,
          stops: {
            create: stops.map((s, i) => ({
              num: i + 1,
              title: s.title,
              desc: s.desc,
              placeId: s.placeId ?? null,
              lat: s.lat ?? null,
              lon: s.lon ?? null,
            })),
          },
        },
        include: { stops: { orderBy: { num: 'asc' } } },
      });
    },

    async updateRoute(
      id: number,
      data: Partial<{
        slug: string;
        title: string;
        audience: string;
        description: string;
        duration: string;
        budget: string;
        status: 'draft' | 'published';
      }>,
      stops?: {
        title: string;
        desc: string;
        placeId?: string | null;
        lat?: number | null;
        lon?: number | null;
      }[],
    ) {
      return prisma.$transaction(async (tx) => {
        if (stops) {
          await tx.routeStop.deleteMany({ where: { routeId: id } });
          await tx.routeStop.createMany({
            data: stops.map((s, i) => ({
              routeId: id,
              num: i + 1,
              title: s.title,
              desc: s.desc,
              placeId: s.placeId ?? null,
              lat: s.lat ?? null,
              lon: s.lon ?? null,
            })),
          });
        }
        return tx.culturalRoute.update({
          where: { id },
          data,
          include: { stops: { orderBy: { num: 'asc' } } },
        });
      });
    },

    async deleteRoute(id: number) {
      return prisma.culturalRoute.delete({ where: { id } });
    },
  };
}

export type ContentService = ReturnType<typeof makeContentService>;
