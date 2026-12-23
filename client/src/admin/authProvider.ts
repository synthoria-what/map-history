import type { AuthProvider } from 'react-admin';
import { api } from '../api';
import type { User } from '../types';

let cachedUser: User | null = null;
let cachedAt = 0;
let meInFlight: Promise<User | null> | null = null;
const CACHE_TTL_MS = 5000;

async function fetchCurrentUser(force = false): Promise<User | null> {
  const now = Date.now();
  if (!force && cachedUser && now - cachedAt < CACHE_TTL_MS) {
    return cachedUser;
  }
  if (meInFlight) return meInFlight;

  meInFlight = (async () => {
    const result = await api.auth.me();
    const user = result.ok ? result.data.user : null;
    cachedUser = user;
    cachedAt = Date.now();
    return user;
  })().finally(() => {
    meInFlight = null;
  });

  return meInFlight;
}

function clearAuthCache() {
  cachedUser = null;
  cachedAt = 0;
}

export const authProvider: AuthProvider = {
  login: async ({ username, password }) => {
    clearAuthCache();
    // username = email
    const result = await api.auth.login(username, password);
    if (!result.ok) {
      throw new Error((result.data as { error?: string }).error || 'Ошибка входа');
    }
    const user = result.data.user ?? (await fetchCurrentUser(true));
    if (!user || (user.role !== 'admin' && user.role !== 'moderator')) {
      await api.auth.logout();
      clearAuthCache();
      throw new Error('Недостаточно прав для доступа к админке');
    }
    cachedUser = user;
    cachedAt = Date.now();
    return Promise.resolve();
  },

  logout: async () => {
    const hadSession = cachedUser !== null;
    clearAuthCache();
    if (hadSession) {
      await api.auth.logout();
    }
    return Promise.resolve();
  },

  checkAuth: async () => {
    const user = await fetchCurrentUser();
    if (!user) {
      throw new Error('Не авторизован');
    }
    if (user.role !== 'admin' && user.role !== 'moderator') {
      throw new Error('Недостаточно прав');
    }
    return Promise.resolve();
  },

  checkError: (error) => {
    const status = error?.status;
    if (status === 401) {
      clearAuthCache();
      return Promise.reject();
    }
    return Promise.resolve();
  },

  getIdentity: async () => {
    const user = await fetchCurrentUser();
    if (!user) throw new Error('Не авторизован');
    return Promise.resolve({ id: user.id, fullName: user.name, email: user.email });
  },

  getPermissions: async () => {
    const user = await fetchCurrentUser();
    if (!user) return Promise.resolve('user');
    return Promise.resolve(user.role);
  },
};
