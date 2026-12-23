import type { FavoriteRow, Place, Route, User } from './types';
import { getAdminApiBase } from './lib/adminConfig';

const BASE = import.meta.env.BASE_URL || '/';
const IS_STATIC_DEMO = import.meta.env.VITE_STATIC_DEMO === 'true';
export const API_BASE_URL = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');

export function apiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return API_BASE_URL ? `${API_BASE_URL}${normalized}` : normalized;
}

function assetUrl(relative: string): string {
  return `${BASE}${relative.replace(/^\//, '')}`;
}

let cachedCsrfToken: string | null = null;

export function captureCsrfToken(res: Response): void {
  const fromHeader = res.headers.get('x-csrf-token');
  if (fromHeader) cachedCsrfToken = fromHeader;
}

export function getCsrfToken(): string | null {
  if (typeof document !== 'undefined') {
    const match = document.cookie.match(/(?:^|;\s*)csrf_token=([^;]+)/);
    if (match) {
      cachedCsrfToken = decodeURIComponent(match[1]);
      return cachedCsrfToken;
    }
  }
  return cachedCsrfToken;
}

export const STATIC_SYSTEM_PLACES: Place[] = [
  {
    id: 'theatre',
    type: 'system',
    category: 'theatre',
    title: 'Челябинский государственный Молодёжный театр',
    shortTitle: 'Молодёжный театр',
    address: 'ул. Кирова, 116',
    coords: [55.1644, 61.4026],
    images: {
      today: assetUrl('images/theatre-today.webp'),
      history: assetUrl('images/theatre-history.webp'),
    },
    today: {
      badge: '2027 · Афиша',
      desc: '17 июня в 19:00 — «Собачье сердце» по роману М. Булгакова. Театр для всей семьи, сочетающий классику и современный взгляд на искусство.',
      event: { title: 'Собачье сердце', date: '2027-06-17', time: '19:00' },
    },
    history: {
      badge: '1903–1980 · Архив',
      desc: 'Народный дом открылся в ноябре 1903 года. Здесь размещался самый крупный в городе театрально-концертный зал, библиотека-читальня и первый детский сад.',
      period: '1903–1980',
    },
  },
  {
    id: 'kirovka',
    type: 'system',
    category: 'family',
    title: 'Культурный кластер «Кировка»',
    shortTitle: 'Кластер «Кировка»',
    address: 'ул. Кирова, 94',
    coords: [55.1618, 61.4011],
    today: {
      badge: 'Выходной · Бесплатно',
      desc: '«Песочные истории» — крепость из кинетического песка и история города на ощупь. В День города здесь проходит акция «Челябинск читающий».',
    },
    history: {
      badge: '1930–1990 · Архив',
      desc: 'В прошлом — главная торговая магистраль Уфимская с купеческими домами, типографиями и первыми городскими фотоателье середины XX века.',
      period: '1930–1990',
    },
  },
  {
    id: 'miass',
    type: 'system',
    category: 'walk',
    title: 'Набережная реки Миасс',
    shortTitle: 'Набережная Миасса',
    address: 'ул. Труда, 153',
    coords: [55.1691, 61.4048],
    today: {
      badge: '13.09 · Праздник',
      desc: 'Вернисаж общественных организаций и творческих союзов города. Открытые лекции, уличные выставки и музыкальные вечера у воды.',
      event: { title: 'Вернисаж', date: '2027-09-13' },
    },
    history: {
      badge: '1940–1985 · Архив',
      desc: 'Рядом с Хлебной площадью располагались деревянные пристани, торговые ряды и первые каменные мосты, связывавшие центр с Заречьем.',
      period: '1940–1985',
    },
  },
  {
    id: 'library',
    type: 'system',
    category: 'family',
    title: 'Детская библиотека №17',
    shortTitle: 'Библиотека №17',
    address: 'ул. Свободы, 88',
    coords: [55.1629, 61.4112],
    today: {
      badge: 'Будний вечер · 0+',
      desc: '«Мамины сказки» (0+), мастер-класс по росписи фигурок и настольная «Озорная игротека» — игры серии «Удивительный Челябинск».',
    },
    history: {
      badge: '1950–1990 · Архив',
      desc: 'Открыта в послевоенные годы как районный читальный зал и кружок юных краеведов, где школьники собирали первые фотоальбомы города.',
      period: '1950–1990',
    },
  },
];

export const STATIC_ROUTES: Route[] = [
  {
    id: 'family',
    title: 'Молодая семья с ребёнком',
    audience: 'Семья с детьми',
    duration: '3–4 ч',
    budget: 'Бесплатно / до 500 ₽',
    stops: [
      {
        num: 1,
        title: 'Кластер «Кировка» · «Песочные истории»',
        desc: 'Крепость из кинетического песка, история города на ощупь',
        placeId: 'kirovka',
      },
      {
        num: 2,
        title: '«Озорная игротека»',
        desc: 'Настольные игры «Удивительный Челябинск»',
        placeId: 'kirovka',
      },
      {
        num: 3,
        title: 'Детская библиотека №17 (0+)',
        desc: 'Мастер-класс по росписи фигурок и «Мамины сказки»',
        placeId: 'library',
      },
    ],
  },
];

function filterStaticPlaces(category: string | null, search: string | null): Place[] {
  let result = [...STATIC_SYSTEM_PLACES];
  if (category && category !== 'all') {
    result = result.filter((p) => p.category === category);
  }
  if (search && search.trim()) {
    const q = search.trim().toLowerCase();
    result = result.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.shortTitle.toLowerCase().includes(q) ||
        p.address.toLowerCase().includes(q) ||
        (p.today?.desc || '').toLowerCase().includes(q) ||
        (p.history?.desc || '').toLowerCase().includes(q),
    );
  }
  return result;
}

export interface ApiResult<T> {
  ok: boolean;
  status: number;
  data: T;
}

export interface AuthSessionInfo {
  authType: string;
  activeSessions: number;
  accessExpiresAt: string | null;
  accessTtlSeconds: number;
}

export interface ActiveSessionRow {
  id: number;
  jti: string;
  user_agent: string | null;
  ip_address: string | null;
  created_at: string;
  expires_at: string;
}

export interface AdminStats {
  places: {
    total: number;
    pending: number;
    approved: number;
    rejected: number;
    publicCount: number;
    systemCount: number;
  };
  users: {
    total: number;
    admins: number;
    moderators: number;
  };
  sessions: {
    activeTotal: number;
    myActive: number;
  };
  recentPending: Place[];
}

let refreshInFlight: Promise<boolean> | null = null;

export async function refreshAuthSession(): Promise<boolean> {
  if (IS_STATIC_DEMO) return false;
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    try {
      const csrf = getCsrfToken();
      const res = await fetch(apiUrl('/api/auth/refresh'), {
        method: 'POST',
        credentials: 'include',
        headers: csrf ? { 'X-CSRF-Token': csrf } : undefined,
      });
      captureCsrfToken(res);
      return res.ok;
    } catch {
      return false;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

async function rawFetch<T>(path: string, options?: RequestInit): Promise<ApiResult<T>> {
  try {
    const method = (options?.method || 'GET').toUpperCase();
    const csrf =
      method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS'
        ? getCsrfToken()
        : null;

    const hasBody = options?.body !== undefined && options?.body !== null;
    const headers: Record<string, string> = {
      ...(hasBody ? { 'Content-Type': 'application/json' } : {}),
      ...(csrf ? { 'X-CSRF-Token': csrf } : {}),
      ...(options?.headers as Record<string, string> | undefined),
    };

    const response = await fetch(apiUrl(path), {
      credentials: 'include',
      ...options,
      headers,
    });
    captureCsrfToken(response);

    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return { ok: false, status: response.status, data: {} as T };
    }
    const data = (await response.json()) as T;
    return { ok: response.ok, status: response.status, data };
  } catch {
    return { ok: false, status: 0, data: {} as T };
  }
}

async function request<T>(
  path: string,
  options?: RequestInit,
  allowRefresh = true,
): Promise<ApiResult<T>> {
  const res = await rawFetch<T>(path, options);
  const isAuthBypass =
    path === '/api/auth/login' ||
    path === '/api/auth/register' ||
    path === '/api/auth/refresh' ||
    path === '/api/auth/logout';

  if (res.status === 401 && allowRefresh && !isAuthBypass) {
    const refreshed = await refreshAuthSession();
    if (refreshed) {
      return rawFetch<T>(path, options);
    }
  }
  return res;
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

export interface AuthResponse {
  success: boolean;
  user: User;
  accessToken?: string;
  expiresIn?: number;
  error?: string;
}

// ---------- afisha & routes (admin-managed content) ----------

export interface AfishaEventDto {
  id: string;
  dbId: number;
  title: string;
  description: string;
  venue: string;
  placeId: string | null;
  category: string;
  categoryName: string;
  price: string;
  image: string | null;
  date: string;
  startsAt?: string;
  status: 'draft' | 'published';
}

export interface RouteStopDto {
  num: number;
  title: string;
  desc: string;
  placeId: string | null;
  coords: [number, number] | null;
}

export interface CulturalRouteDto {
  id: string;
  dbId: number;
  slug: string;
  title: string;
  audience: string;
  description: string;
  duration: string;
  budget: string;
  status: 'draft' | 'published';
  stops: RouteStopDto[];
}

export const api = {
  auth: {
    login(email: string, password: string) {
      if (IS_STATIC_DEMO) {
        return Promise.resolve({
          ok: false,
          status: 503,
          data: {
            success: false,
            error: 'Вход доступен при запущенном локальном сервере API',
          } as unknown as AuthResponse,
        });
      }
      return request<AuthResponse>(
        '/api/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        },
        false,
      );
    },
    register(name: string, email: string, password: string) {
      if (IS_STATIC_DEMO) {
        return Promise.resolve({
          ok: false,
          status: 503,
          data: {
            success: false,
            error: 'Регистрация доступна при запущенном локальном сервере API',
          } as unknown as AuthResponse,
        });
      }
      return request<AuthResponse>(
        '/api/auth/register',
        {
          method: 'POST',
          body: JSON.stringify({ name, email, password }),
        },
        false,
      );
    },
    refresh() {
      if (IS_STATIC_DEMO) {
        return Promise.resolve({ ok: false, status: 503, data: {} as AuthResponse });
      }
      return rawFetch<AuthResponse>('/api/auth/refresh', { method: 'POST' });
    },
    logout() {
      if (IS_STATIC_DEMO) {
        return Promise.resolve({ ok: true, status: 200, data: { success: true } });
      }
      return request<{ success: boolean }>('/api/auth/logout', { method: 'POST' }, false);
    },
    logoutAll() {
      if (IS_STATIC_DEMO) {
        return Promise.resolve({ ok: true, status: 200, data: { success: true } });
      }
      return request<{ success: boolean }>('/api/auth/logout-all', { method: 'POST' });
    },
    me() {
      if (IS_STATIC_DEMO) {
        return Promise.resolve({
          ok: false,
          status: 401,
          data: {} as { user: User; session?: AuthSessionInfo },
        });
      }
      return request<{ user: User; session?: AuthSessionInfo }>('/api/auth/me', undefined, false);
    },
    sessions() {
      if (IS_STATIC_DEMO) {
        return Promise.resolve({
          ok: true,
          status: 200,
          data: { sessions: [] as ActiveSessionRow[] },
        });
      }
      return request<{ sessions: ActiveSessionRow[] }>('/api/auth/sessions');
    },
  },

  admin: {
    stats() {
      return request<AdminStats>(`${getAdminApiBase()}/stats`);
    },
    revokeUserSessions(userId: number | string) {
      return request<{ success: boolean; revoked: number }>(
        `${getAdminApiBase()}/users/${userId}/revoke-sessions`,
        { method: 'POST' },
      );
    },
  },

  places: {
    async getAll(category: string | null, search: string | null) {
      if (IS_STATIC_DEMO) {
        return { ok: true, status: 200, data: filterStaticPlaces(category, search) };
      }
      const params = new URLSearchParams();
      if (category) params.append('category', category);
      if (search) params.append('search', search);
      const query = params.toString();
      const res = await request<Place[]>(`/api/places${query ? `?${query}` : ''}`);
      if (!res.ok) {
        return { ok: true, status: 200, data: filterStaticPlaces(category, search) };
      }
      return res;
    },
    async getById(id: string) {
      if (IS_STATIC_DEMO) {
        const found = STATIC_SYSTEM_PLACES.find((p) => p.id === id);
        return { ok: !!found, status: found ? 200 : 404, data: (found ?? {}) as Place };
      }
      const res = await request<Place>(`/api/places/${id}`);
      if (!res.ok) {
        const found = STATIC_SYSTEM_PLACES.find((p) => p.id === id);
        return { ok: !!found, status: found ? 200 : 404, data: (found ?? {}) as Place };
      }
      return res;
    },
    create(placeData: PlacePayload) {
      return request<{ success: boolean; place: Place }>('/api/user-places', {
        method: 'POST',
        body: JSON.stringify(placeData),
      });
    },
    update(id: string, placeData: PlacePayload) {
      return request<{ success: boolean; place: Place }>(`/api/user-places/${id}`, {
        method: 'PUT',
        body: JSON.stringify(placeData),
      });
    },
    delete(id: string) {
      return request<{ success: boolean }>(`/api/user-places/${id}`, {
        method: 'DELETE',
      });
    },
    getMy() {
      if (IS_STATIC_DEMO) {
        return Promise.resolve({ ok: true, status: 200, data: [] as Place[] });
      }
      return request<Place[]>('/api/user-places/my');
    },
  },

  favorites: {
    getAll() {
      if (IS_STATIC_DEMO) {
        return Promise.resolve({ ok: true, status: 200, data: [] as FavoriteRow[] });
      }
      return request<FavoriteRow[]>('/api/favorites');
    },
    add(placeId: string, placeType = 'system') {
      return request<{ success: boolean }>('/api/favorites', {
        method: 'POST',
        body: JSON.stringify({ placeId, placeType }),
      });
    },
    remove(placeId: string, placeType = 'system') {
      return request<{ success: boolean }>(
        `/api/favorites/${placeId}?placeType=${placeType}`,
        { method: 'DELETE' },
      );
    },
  },

  routes: {
    async getAll() {
      if (IS_STATIC_DEMO) {
        return { ok: true, status: 200, data: STATIC_ROUTES };
      }
      const res = await request<Route[]>('/api/routes');
      if (!res.ok) return { ok: true, status: 200, data: STATIC_ROUTES };
      return res;
    },
    async getById(id: string) {
      if (IS_STATIC_DEMO) {
        const found = STATIC_ROUTES.find((r) => r.id === id) ?? STATIC_ROUTES[0];
        return { ok: true, status: 200, data: found };
      }
      const res = await request<Route>(`/api/routes/${id}`);
      if (!res.ok) {
        const found = STATIC_ROUTES.find((r) => r.id === id) ?? STATIC_ROUTES[0];
        return { ok: true, status: 200, data: found };
      }
      return res;
    },
  },

  upload(dataUrl: string) {
    return request<{ success: boolean; url: string }>('/api/upload', {
      method: 'POST',
      body: JSON.stringify({ data: dataUrl }),
    });
  },

  afisha: {
    list() {
      if (IS_STATIC_DEMO) {
        return Promise.resolve({ ok: true, status: 200, data: [] as AfishaEventDto[] });
      }
      return request<AfishaEventDto[]>('/api/afisha');
    },
    adminList() {
      return request<AfishaEventDto[]>(`${getAdminApiBase()}/afisha`);
    },
    create(payload: Record<string, unknown>) {
      return request<{ success: boolean; event: AfishaEventDto; error?: string }>(
        `${getAdminApiBase()}/afisha`,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
      );
    },
    update(id: number, payload: Record<string, unknown>) {
      return request<{ success: boolean; event: AfishaEventDto; error?: string }>(
        `${getAdminApiBase()}/afisha/${id}`,
        {
          method: 'PUT',
          body: JSON.stringify(payload),
        },
      );
    },
    remove(id: number) {
      return request<{ success: boolean; error?: string }>(
        `${getAdminApiBase()}/afisha/${id}`,
        { method: 'DELETE' },
      );
    },
  },

  culturalRoutes: {
    list() {
      if (IS_STATIC_DEMO) {
        return Promise.resolve({ ok: true, status: 200, data: [] as CulturalRouteDto[] });
      }
      return request<CulturalRouteDto[]>('/api/routes');
    },
    getById(id: string) {
      if (IS_STATIC_DEMO) {
        const found = STATIC_ROUTES.find((r) => r.id === id) ?? STATIC_ROUTES[0];
        return Promise.resolve({ ok: true, status: 200, data: found as unknown as CulturalRouteDto });
      }
      return request<CulturalRouteDto>(`/api/routes/${id}`);
    },
    adminList() {
      return request<CulturalRouteDto[]>(`${getAdminApiBase()}/routes`);
    },
    create(payload: Record<string, unknown>) {
      return request<{ success: boolean; route: CulturalRouteDto; error?: string }>(
        `${getAdminApiBase()}/routes`,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
      );
    },
    update(id: number, payload: Record<string, unknown>) {
      return request<{ success: boolean; route: CulturalRouteDto; error?: string }>(
        `${getAdminApiBase()}/routes/${id}`,
        {
          method: 'PUT',
          body: JSON.stringify(payload),
        },
      );
    },
    remove(id: number) {
      return request<{ success: boolean; error?: string }>(
        `${getAdminApiBase()}/routes/${id}`,
        { method: 'DELETE' },
      );
    },
  },
};
