import type { DataProvider, RaRecord } from 'react-admin';
import { HttpError } from 'react-admin';
import { apiUrl, captureCsrfToken, getCsrfToken, refreshAuthSession } from '../api';
import { getAdminApiBase } from '../lib/adminConfig';

// ---------------------------------------------------------------------------
// Authenticated HTTP client for React-Admin (cookies + CSRF + silent refresh)
// ---------------------------------------------------------------------------

export interface AdminFetchOptions {
  method?: string;
  body?: string;
  headers?: HeadersInit;
}

async function performAdminFetch(url: string, options: AdminFetchOptions = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const headers = new Headers(options.headers);
  if (!headers.has('Accept')) headers.set('Accept', 'application/json');
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
    const csrf = getCsrfToken();
    if (csrf) headers.set('X-CSRF-Token', csrf);
  }

  const res = await fetch(apiUrl(url), {
    method,
    body: options.body,
    headers,
    credentials: 'include',
  });
  captureCsrfToken(res);

  const text = await res.text();
  let json: unknown = {};
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = { error: text };
    }
  }
  return { status: res.status, ok: res.ok, headers: res.headers, body: text, json };
}

export async function adminHttpClient(url: string, options: AdminFetchOptions = {}) {
  let result = await performAdminFetch(url, options);

  if (result.status === 401) {
    const refreshed = await refreshAuthSession();
    if (refreshed) {
      result = await performAdminFetch(url, options);
    }
  }

  if (!result.ok) {
    const errBody = result.json as { error?: string; message?: string } | null;
    const message = errBody?.error || errBody?.message || `Ошибка сервера (${result.status})`;
    throw new HttpError(message, result.status, result.json);
  }

  return {
    status: result.status,
    headers: result.headers,
    body: result.body,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    json: result.json as any,
  };
}

// ---------------------------------------------------------------------------
// Server data shapes -> the shapes the admin UI works with
// ---------------------------------------------------------------------------

type AnyRec = Record<string, unknown>;
type Rec = RaRecord & AnyRec;
type GetListP = Parameters<DataProvider['getList']>[1];
type GetOneP = Parameters<DataProvider['getOne']>[1];
type GetManyP = Parameters<DataProvider['getMany']>[1];
type UpdateP = Parameters<DataProvider['update']>[1];
type CreateP = Parameters<DataProvider['create']>[1];
type DeleteP = Parameters<DataProvider['delete']>[1];
type DeleteManyP = Parameters<DataProvider['deleteMany']>[1];
type UpdateManyP = Parameters<DataProvider['updateMany']>[1];

export const categoryNames: Record<string, string> = {
  theatre: 'Театр',
  family: 'Семья',
  walk: 'Прогулка',
  museum: 'Музей',
  park: 'Парк',
  restaurant: 'Кафе/Ресторан',
  other: 'Другое',
};

export const statusNames: Record<string, string> = {
  pending: 'На проверке',
  approved: 'Одобрена',
  rejected: 'Отклонена',
};

// A place as the server returns it: snake_case columns plus a formatted
// `coords: [lat, lon]` array. The admin works with camelCase.
export function normalizePlace(raw: AnyRec): AnyRec {
  const p = { ...raw };
  if (p.coords && p.lat === undefined) {
    p.lat = (p.coords as number[])[0];
    p.lon = (p.coords as number[])[1];
  }
  if (p.short_title !== undefined && p.shortTitle === undefined) p.shortTitle = p.short_title;
  if (p.created_at !== undefined && p.createdAt === undefined) p.createdAt = p.created_at;
  if (p.userId === undefined && p.user_id !== undefined) {
    p.userId = p.user_id;
    p.userName = p.authorName;
  }
  const todayObj = p.today as { desc?: string } | undefined;
  const historyObj = p.history as { desc?: string } | undefined;
  if (p.descriptionToday === undefined && todayObj?.desc !== undefined) {
    p.descriptionToday = todayObj.desc;
  }
  if (p.descriptionHistory === undefined && historyObj?.desc !== undefined) {
    p.descriptionHistory = historyObj.desc;
  }
  return p;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

// Convert server Afisha DTO -> React-Admin record (numeric id + split local date/time)
export function normalizeAfisha(raw: AnyRec): AnyRec {
  const rec = { ...raw };
  const numericId = rec.dbId ?? String(rec.id ?? '').replace(/^evt-/, '');
  rec.id = Number(numericId) || rec.id;

  const iso = (rec.date || rec.startsAt) as string | undefined;
  if (iso) {
    const d = new Date(iso);
    if (!Number.isNaN(d.getTime())) {
      rec.startsDate = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
      rec.startsTime = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
    }
  }
  return rec;
}

// Convert React-Admin Afisha form data -> server payload combining date + time
function toAfishaPayload(data: AnyRec): AnyRec {
  const datePart = String(data.startsDate || data.startsAt || '').trim();
  const timePart = String(data.startsTime || data.time || '').trim();

  let startsAtIso = datePart;
  if (/^\d{4}-\d{2}-\d{2}$/.test(datePart)) {
    const [y, m, d] = datePart.split('-').map(Number);
    const timeMatch = /^(\d{1,2}):(\d{2})$/.exec(timePart);
    const hours = timeMatch ? Math.min(23, Math.max(0, Number(timeMatch[1]))) : 12;
    const mins = timeMatch ? Math.min(59, Math.max(0, Number(timeMatch[2]))) : 0;
    startsAtIso = new Date(y, m - 1, d, hours, mins, 0, 0).toISOString();
  } else if (datePart) {
    const parsed = new Date(datePart);
    if (!Number.isNaN(parsed.getTime())) {
      startsAtIso = parsed.toISOString();
    }
  }

  const imageVal = typeof data.image === 'string' ? data.image.trim() : data.image;
  const placeIdVal = typeof data.placeId === 'string' ? data.placeId.trim() : data.placeId;

  return {
    title: String(data.title ?? '').trim(),
    description: String(data.description ?? ''),
    venue: String(data.venue ?? '').trim(),
    placeId: placeIdVal || null,
    category: String(data.category || 'other'),
    price: String(data.price ?? '').trim(),
    image: imageVal || null,
    startsAt: startsAtIso,
    status: data.status === 'draft' ? 'draft' : 'published',
  };
}

// Convert server Route DTO -> React-Admin record (numeric id = dbId)
export function normalizeRoute(raw: AnyRec): AnyRec {
  const rec = { ...raw };
  if (rec.dbId !== undefined) {
    rec.id = rec.dbId;
  }
  return rec;
}

// What the server expects when creating/updating a place
function toPlacePayload(data: AnyRec): AnyRec {
  const payload: AnyRec = {
    title: data.title,
    shortTitle: data.shortTitle ?? data.short_title,
    address: data.address,
    lat: data.lat == null ? data.lat : Number(data.lat),
    lon: data.lon == null ? data.lon : Number(data.lon),
    category: data.category,
    descriptionToday: data.descriptionToday ?? '',
    descriptionHistory: data.descriptionHistory ?? '',
  };
  if (data.status !== undefined) payload.status = data.status;
  if (data.rejectReason !== undefined) payload.rejectReason = data.rejectReason;
  // Keep the existing photos when the edit form doesn't send new ones
  if (data.imageToday !== undefined) payload.imageToday = data.imageToday;
  if (data.imageHistory !== undefined) payload.imageHistory = data.imageHistory;
  return payload;
}

// Map a react-admin filter to the query params the server understands
function filterParams(filter: AnyRec = {}): URLSearchParams {
  const q = new URLSearchParams();
  const parts: string[] = [];
  if (filter.search) parts.push(String(filter.search));
  if (filter.title) parts.push(String(filter.title));
  if (filter.address) parts.push(String(filter.address));
  if (filter.userEmail) parts.push(String(filter.userEmail));
  if (parts.length) q.set('search', parts.join(' '));
  if (filter.category) q.set('category', String(filter.category));
  if (filter.status) q.set('status', String(filter.status));
  if (filter.role) q.set('role', String(filter.role));
  return q;
}

function placeId(id: string | number): string {
  const s = String(id);
  return s.startsWith('user-') ? s : `user-${s}`;
}

function isPlaceResource(resource: string): boolean {
  return resource === 'places' || resource === 'queue';
}

function serverIdFor(resource: string, id: string | number, data?: AnyRec): string {
  if (isPlaceResource(resource)) return placeId(id);
  if (resource === 'afisha') {
    if (data?.dbId) return String(data.dbId);
    return String(id).replace(/^evt-/, '');
  }
  if (resource === 'routes') {
    if (data?.dbId) return String(data.dbId);
    return String(id);
  }
  return String(id);
}

function sortRecords(rows: AnyRec[], field?: string, order?: string): AnyRec[] {
  if (!field || !order) return rows;
  const dir = order === 'DESC' ? -1 : 1;
  return [...rows].sort((a, b) => {
    const av = a[field];
    const bv = b[field];
    if (av == null && bv == null) return 0;
    if (av == null) return 1;
    if (bv == null) return -1;
    if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir;
    return String(av).localeCompare(String(bv), 'ru') * dir;
  });
}

// ---------------------------------------------------------------------------

const impl = {
  getList: async (resource: string, params: GetListP) => {
    const { page = 1, perPage = 25 } = params.pagination || {};
    const { field, order } = params.sort || {};
    const filter = (params.filter || {}) as AnyRec;

    // Admin-managed content resources (afisha events, cultural routes)
    // return flat arrays from the server; filter, sort, and page client-side.
    if (resource === 'afisha' || resource === 'routes') {
      const { json } = await adminHttpClient(`${getAdminApiBase()}/${resource}`);
      let all = ((Array.isArray(json) ? json : []) as AnyRec[]).map(
        resource === 'afisha' ? normalizeAfisha : normalizeRoute,
      );

      const q = String(filter.search || filter.title || '').trim().toLowerCase();
      if (q) {
        all = all.filter((item) => {
          const hay = [item.title, item.venue, item.slug, item.audience, item.description]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          return hay.includes(q);
        });
      }
      if (filter.category) {
        all = all.filter((item) => item.category === filter.category);
      }
      if (filter.status) {
        all = all.filter((item) => item.status === filter.status);
      }

      all = sortRecords(all, field, order);
      const start = (page - 1) * perPage;
      return { data: all.slice(start, start + perPage) as Rec[], total: all.length };
    }

    if (resource === 'queue') {
      const { json } = await adminHttpClient(`${getAdminApiBase()}/queue`);
      const all = ((Array.isArray(json) ? json : []) as AnyRec[]).map(
        normalizePlace as (r: AnyRec) => Rec,
      );
      const start = (page - 1) * perPage;
      return { data: all.slice(start, start + perPage) as Rec[], total: all.length };
    }

    const query = filterParams(filter);
    query.append('page', String(page));
    query.append('perPage', String(perPage));
    if (field && order) query.append('sort', `${field}:${order}`);

    const { json } = await adminHttpClient(`${getAdminApiBase()}/${resource}?${query.toString()}`);
    const rows: AnyRec[] = Array.isArray(json) ? json : json.data || [];
    const data = (isPlaceResource(resource) ? rows.map(normalizePlace) : rows) as Rec[];
    return { data, total: json.total ?? data.length };
  },

  getOne: async (resource: string, params: GetOneP) => {
    const id = serverIdFor(resource, params.id);
    const { json } = await adminHttpClient(`${getAdminApiBase()}/${resource}/${id}`);
    if (resource === 'afisha') {
      return { data: normalizeAfisha(json as AnyRec) as Rec };
    }
    if (resource === 'routes') {
      return { data: normalizeRoute(json as AnyRec) as Rec };
    }
    return { data: (isPlaceResource(resource) ? normalizePlace(json) : json) as Rec };
  },

  getMany: async (resource: string, params: GetManyP) => {
    const { json } = await adminHttpClient(`${getAdminApiBase()}/${resource}?ids=${params.ids.join(',')}`);
    const rows: AnyRec[] = Array.isArray(json) ? json : json.data || [];
    return { data: rows as Rec[] };
  },

  getManyReference: async () => ({ data: [] as never[], total: 0 }),

  update: async (resource: string, params: UpdateP) => {
    const id = serverIdFor(resource, params.id, params.data as AnyRec);
    const body =
      isPlaceResource(resource)
        ? toPlacePayload(params.data)
        : resource === 'afisha'
          ? toAfishaPayload(params.data)
          : params.data;

    const { json } = await adminHttpClient(`${getAdminApiBase()}/${resource}/${id}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    });
    const record = (json.event || json.route || json.place || json.data || json) as AnyRec;
    if (resource === 'afisha') return { data: normalizeAfisha(record) as Rec };
    if (resource === 'routes') return { data: normalizeRoute(record) as Rec };
    return { data: (isPlaceResource(resource) ? normalizePlace(record) : record) as Rec };
  },

  updateMany: async (resource: string, params: UpdateManyP) => {
    const results = await Promise.all(
      params.ids.map((id: string | number) => {
        const sid = serverIdFor(resource, id);
        const body =
          isPlaceResource(resource)
            ? toPlacePayload(params.data)
            : resource === 'afisha'
              ? toAfishaPayload(params.data)
              : params.data;
        return adminHttpClient(`${getAdminApiBase()}/${resource}/${sid}`, {
          method: 'PUT',
          body: JSON.stringify(body),
        }).then(({ json }) => {
          const rec = (json.event || json.route || json.place || json.data || json) as AnyRec;
          if (resource === 'afisha') return normalizeAfisha(rec) as Rec;
          if (resource === 'routes') return normalizeRoute(rec) as Rec;
          return (isPlaceResource(resource) ? normalizePlace(rec) : rec) as Rec;
        });
      }),
    );
    return { data: results.map((r) => r.id) as (string | number)[] };
  },

  create: async (resource: string, params: CreateP) => {
    const body =
      resource === 'afisha'
        ? toAfishaPayload(params.data)
        : isPlaceResource(resource)
          ? toPlacePayload(params.data)
          : params.data;

    const { json } = await adminHttpClient(`${getAdminApiBase()}/${resource}`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
    const record = (json.event || json.route || json.place || json.data || json) as AnyRec;
    if (resource === 'afisha') return { data: normalizeAfisha(record) as Rec };
    if (resource === 'routes') return { data: normalizeRoute(record) as Rec };
    return { data: (isPlaceResource(resource) ? normalizePlace(record) : record) as Rec };
  },

  delete: async (resource: string, params: DeleteP) => {
    const id = serverIdFor(resource, params.id, params.previousData as AnyRec | undefined);
    await adminHttpClient(`${getAdminApiBase()}/${resource}/${id}`, { method: 'DELETE' });
    return { data: { id: params.id } as unknown as RaRecord };
  },

  deleteMany: async (resource: string, params: DeleteManyP) => {
    await Promise.all(
      params.ids.map((id: string | number) =>
        adminHttpClient(`${getAdminApiBase()}/${resource}/${serverIdFor(resource, id)}`, { method: 'DELETE' }),
      ),
    );
    return { data: params.ids };
  },
};

export const dataProvider = impl as unknown as DataProvider;
