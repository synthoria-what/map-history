import type { PrismaClient } from '@prisma/client';

const recent = {
  orderBy: { updatedAt: 'desc' },
  take: 4,
  select: { id: true, title: true, createdAt: true, updatedAt: true },
} as const;

const day = 86_400_000;

export async function getOverview(prisma: PrismaClient, isAdmin: boolean) {
  // Челябинск, UTC+5. Граница суток не зависит от часового пояса сервера.
  const offset = 5 * 3_600_000;
  const today = Math.floor((Date.now() + offset) / day) * day - offset;
  const [events, places, routes, users, pending, routeCount, eventCount, placeCount] = await Promise.all([
    prisma.afishaEvent.findMany(recent),
    prisma.userPlace.findMany(recent),
    prisma.culturalRoute.findMany(recent),
    isAdmin ? prisma.user.findMany({
      orderBy: { createdAt: 'desc' }, take: 4, select: { id: true, name: true, createdAt: true },
    }) : [],
    prisma.userPlace.count({ where: { status: 'pending' } }),
    prisma.culturalRoute.count({ where: { status: 'published' } }),
    prisma.afishaEvent.count({ where: { status: 'published' } }),
    prisma.userPlace.count({ where: { status: 'approved' } }),
  ]);
  const changes = [
    ...events.map(item => ({ ...item, resource: 'afisha' })),
    ...places.map(item => ({ ...item, resource: 'places', id: `user-${item.id}` })),
    ...routes.map(item => ({ ...item, resource: 'routes' })),
    ...users.map(item => ({
      resource: 'users', id: item.id, title: item.name, createdAt: item.createdAt, updatedAt: item.createdAt,
    })),
  ].sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime()).slice(0, 4);

  const common = { pending, routeCount, eventCount, placeCount, changes };
  if (!isAdmin) return common;
  const [sessions, yesterday, userCount, newUsers] = await Promise.all([
    prisma.session.count({ where: { createdAt: { gte: new Date(today) } } }),
    prisma.session.count({ where: { createdAt: { gte: new Date(today - day), lt: new Date(today) } } }),
    prisma.user.count(),
    prisma.user.count({ where: { createdAt: { gte: new Date(Date.now() - 7 * day) } } }),
  ]);
  return { ...common, accounts: { sessions, yesterday, userCount, newUsers } };
}

export async function searchAdmin(prisma: PrismaClient, query: string, isAdmin: boolean) {
  // SQLite's built-in case folding only handles ASCII.
  const words = query.toLowerCase().split(/\s+/);
  const matches = (text: string) => {
    const value = text.toLowerCase();
    return words.every(word => value.includes(word));
  };
  const [events, places, routes, users] = await Promise.all([
    prisma.afishaEvent.findMany({ select: { id: true, title: true, venue: true } }),
    prisma.userPlace.findMany({ select: { id: true, title: true, address: true } }),
    prisma.culturalRoute.findMany({ select: { id: true, title: true } }),
    isAdmin ? prisma.user.findMany({ select: { id: true, name: true, email: true } }) : [],
  ]);
  return [
    ...events.filter(e => matches(e.title + ' ' + e.venue)).slice(0, 4)
      .map(e => ({ resource: 'afisha', id: e.id, title: e.title })),
    ...places.filter(p => matches(p.title + ' ' + p.address)).slice(0, 4)
      .map(p => ({ resource: 'places', id: `user-${p.id}`, title: p.title })),
    ...routes.filter(r => matches(r.title)).slice(0, 4)
      .map(r => ({ resource: 'routes', id: r.id, title: r.title })),
    ...users.filter(u => matches(u.name + ' ' + u.email)).slice(0, 4)
      .map(u => ({ resource: 'users', id: u.id, title: u.name + ' · ' + u.email })),
  ];
}
