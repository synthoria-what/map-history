import type { PrismaClient } from '@prisma/client';
import type { PlaceStatus, UserPlace } from '@prisma/client';

export interface PlaceDto {
  id: string;
  type: 'user';
  category: string;
  title: string;
  shortTitle: string;
  address: string;
  coords: [number, number];
  today: { badge: string; desc: string };
  history: { badge: string; desc: string };
  status: string;
  rejectReason: string | null;
  moderatedAt: string | null;
  authorId: number;
  authorName: string | null;
  authorEmail: string | null;
  images: { today: string | null; history: string | null };
  userId: number;
  createdAt: string;
}

type PlaceWithAuthor = UserPlace & { user?: { name: string; email: string } | null };

export function formatUserPlace(place: PlaceWithAuthor): PlaceDto {
  return {
    id: `user-${place.id}`,
    type: 'user',
    category: place.category,
    title: place.title,
    shortTitle: place.shortTitle,
    address: place.address,
    coords: [place.lat, place.lon],
    today: {
      badge: '2027',
      desc: place.descriptionToday || '',
    },
    history: {
      badge: 'История',
      desc: place.descriptionHistory || '',
    },
    status: place.status || 'approved',
    rejectReason: place.rejectReason || null,
    moderatedAt: place.moderatedAt?.toISOString() || null,
    authorId: place.userId,
    authorName: place.user?.name || null,
    authorEmail: place.user?.email || null,
    images: {
      today: place.imageToday || null,
      history: place.imageHistory || null,
    },
    userId: place.userId,
    createdAt: place.createdAt.toISOString(),
  };
}

export class PlaceError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

export interface PlacePayload {
  title: string;
  shortTitle: string;
  address: string;
  lat: number;
  lon: number;
  category: string;
  descriptionToday: string;
  descriptionHistory: string;
  imageToday?: string | null;
  imageHistory?: string | null;
}

const SORT_MAP: Record<string, 'createdAt' | 'updatedAt' | 'title' | 'address' | 'category' | 'lat' | 'lon' | 'status'> = {
  title: 'title',
  address: 'address',
  category: 'category',
  created_at: 'createdAt',
  updated_at: 'updatedAt',
  lat: 'lat',
  lon: 'lon',
  status: 'status',
};

export function makePlacesService(prisma: PrismaClient) {
  const STATUS: Record<string, PlaceStatus> = { pending: 'pending', approved: 'approved', rejected: 'rejected' };

  return {
    async getAllApproved() {
      return prisma.userPlace.findMany({
        where: { status: 'approved' },
        orderBy: { createdAt: 'desc' },
        include: { user: { select: { name: true, email: true } } },
      });
    },

    async getById(id: number, userId: number | null = null) {
      const where: Record<string, unknown> = { id };
      if (userId) {
        where.OR = [{ userId }, { status: 'approved' }];
      } else {
        where.status = 'approved';
      }
      return prisma.userPlace.findFirst({ where: where as never, include: { user: { select: { name: true, email: true } } } });
    },

    async getByIdAny(id: number) {
      return prisma.userPlace.findUnique({ where: { id }, include: { user: { select: { name: true, email: true } } } });
    },

    async create(userId: number, data: PlacePayload, status: 'pending' | 'approved' = 'pending') {
      const place = await prisma.userPlace.create({
        data: {
          userId,
          title: data.title,
          shortTitle: data.shortTitle,
          address: data.address,
          lat: data.lat,
          lon: data.lon,
          category: data.category,
          descriptionToday: data.descriptionToday,
          descriptionHistory: data.descriptionHistory,
          imageToday: data.imageToday ?? null,
          imageHistory: data.imageHistory ?? null,
          status,
          moderatedAt: status === 'approved' ? new Date() : null,
        },
        include: { user: { select: { name: true, email: true } } },
      });
      return place;
    },

    async update(id: number, userId: number, data: PlacePayload & { status?: PlaceStatus }) {
      const result = await prisma.userPlace.updateMany({
        where: { id, userId },
        data: {
          title: data.title,
          shortTitle: data.shortTitle,
          address: data.address,
          lat: data.lat,
          lon: data.lon,
          category: data.category,
          descriptionToday: data.descriptionToday,
          descriptionHistory: data.descriptionHistory,
          imageToday: data.imageToday ?? undefined,
          imageHistory: data.imageHistory ?? undefined,
          status: data.status ?? 'pending', // statusForSubmission — edits go back to moderation
          updatedAt: new Date(),
        },
      });
      return result.count > 0;
    },

    async moderatorUpdate(
      id: number,
      userId: number,
      data: PlacePayload & { status?: PlaceStatus; rejectReason?: string | null },
    ) {
      const result = await prisma.userPlace.updateMany({
        where: { id, userId },
        data: {
          title: data.title,
          shortTitle: data.shortTitle,
          address: data.address,
          lat: data.lat,
          lon: data.lon,
          category: data.category,
          descriptionToday: data.descriptionToday,
          descriptionHistory: data.descriptionHistory,
          imageToday: data.imageToday ?? undefined,
          imageHistory: data.imageHistory ?? undefined,
          ...(data.status !== undefined
            ? {
                status: data.status,
                moderatedAt: new Date(),
                rejectReason: data.status === 'rejected' ? (data.rejectReason ?? null) : null,
              }
            : data.rejectReason !== undefined
              ? { rejectReason: data.rejectReason }
              : {}),
          updatedAt: new Date(),
        },
      });
      return result.count > 0;
    },

    async delete(id: number, userId: number) {
      const result = await prisma.userPlace.deleteMany({ where: { id, userId } });
      return result.count > 0;
    },

    async getByUser(userId: number) {
      return prisma.userPlace.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        include: { user: { select: { name: true, email: true } } },
      });
    },

    // --- moderation ---

    async findPending() {
      return prisma.userPlace.findMany({
        where: { status: 'pending' },
        orderBy: { createdAt: 'asc' },
        include: { user: { select: { name: true, email: true } } },
      });
    },

    async countPending() {
      return prisma.userPlace.count({ where: { status: 'pending' } });
    },

    async setStatus(id: number, status: PlaceStatus, rejectReason: string | null = null) {
      return prisma.userPlace.update({
        where: { id },
        data: { status, rejectReason: status === 'rejected' ? rejectReason : null, moderatedAt: new Date() },
      });
    },

    // --- list for moderator/admin UI ---

    async listForModeration(filters: {
      search?: string;
      category?: string;
      status?: string;
      page: number;
      perPage: number;
      sort: string;
    }) {
      const { page, perPage } = filters;
      const [sortField = 'created_at', sortOrder = 'DESC'] = filters.sort.split(':');
      const orderBy = SORT_MAP[sortField] || 'createdAt';
      const direction = sortOrder.toUpperCase() === 'ASC' ? 'asc' : 'desc';

      const where: Record<string, unknown> = {};
      const andConditions: Record<string, unknown>[] = [];

      if (filters.search) {
        const words = filters.search.toLowerCase().split(/\s+/).filter(Boolean);
        for (const word of words) {
          andConditions.push({
            OR: [
              { title: { contains: word } },
              { address: { contains: word } },
              { user: { name: { contains: word } } },
              { user: { email: { contains: word } } },
            ],
          });
        }
      }
      if (filters.category) where.category = filters.category;
      if (filters.status && ['pending', 'approved', 'rejected'].includes(filters.status)) {
        where.status = filters.status as PlaceStatus;
      }
      if (andConditions.length) where.AND = andConditions;

      const [total, rows] = await Promise.all([
        prisma.userPlace.count({ where: where as never }),
        prisma.userPlace.findMany({
          where: where as never,
          orderBy: { [orderBy]: direction } as never,
          skip: (page - 1) * perPage,
          take: perPage,
          include: { user: { select: { name: true, email: true } } },
        }),
      ]);

      return { rows, total };
    },

    // helper to check status constant usage (kept for reference)
    get STATUS() {
      return STATUS;
    },
  };
}

export type PlacesService = ReturnType<typeof makePlacesService>;
