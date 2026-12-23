// Client-side resolver for obfuscated admin UI path & privileged API prefix.
//
// URL shape (on the standalone frontend service):
//   UI:  /<24-hex-token>/users, /<24-hex-token>/afisha, /<24-hex-token>/routes, ...
//   API: /api/<20-hex-token>/users, /api/<20-hex-token>/afisha, ...
//
// The standalone frontend verifies the 24-hex URL segment against the backend API
// via GET /api/admin-gate/:token (constant-time, rate-limited) without hardcoding
// any secret in the frontend bundle.

export interface AdminConfig {
  path: string;
  token: string;
  apiPrefix: string;
}

const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');
const TOKEN_PATH_RE = /^\/([a-f0-9]{24})(?:\/|$)/i;

function withApiBase(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return API_BASE ? `${API_BASE}${normalized}` : normalized;
}

function readInitialMetaConfig(): AdminConfig | null {
  if (typeof document === 'undefined') return null;
  const pathMeta = document.querySelector('meta[name="admin-path"]')?.getAttribute('content')?.trim();
  const apiMeta = document.querySelector('meta[name="admin-api"]')?.getAttribute('content')?.trim();
  if (!pathMeta || !apiMeta) return null;
  const cleanPath = pathMeta.replace(/\/+$/, '');
  const match = TOKEN_PATH_RE.exec(cleanPath);
  if (!match) return null;
  return {
    path: cleanPath,
    token: match[1],
    apiPrefix: apiMeta.replace(/\/+$/, ''),
  };
}

let activeConfig: AdminConfig | null = readInitialMetaConfig();

export function extractAdminCandidateToken(pathname: string): string | null {
  const match = TOKEN_PATH_RE.exec(pathname);
  return match ? match[1] : null;
}

export function getAdminConfig(): AdminConfig | null {
  return activeConfig;
}

export function getAdminApiBase(): string {
  return withApiBase(activeConfig?.apiPrefix || '/api');
}

export function setAdminConfig(next: { path: string; apiPrefix: string }): AdminConfig | null {
  const cleanPath = next.path.replace(/\/+$/, '');
  const match = TOKEN_PATH_RE.exec(cleanPath);
  if (!match) return null;
  activeConfig = {
    path: cleanPath,
    token: match[1],
    apiPrefix: next.apiPrefix.replace(/\/+$/, ''),
  };
  return activeConfig;
}

export async function verifyAdminEntry(pathname: string): Promise<AdminConfig | null> {
  const candidateToken = extractAdminCandidateToken(pathname);
  if (!candidateToken) return null;

  if (activeConfig && activeConfig.token === candidateToken) {
    return activeConfig;
  }

  try {
    const res = await fetch(withApiBase(`/api/admin-gate/${encodeURIComponent(candidateToken)}`), {
      credentials: 'include',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { ok?: boolean; path?: string; apiPrefix?: string };
    if (!data.ok || !data.path || !data.apiPrefix) return null;
    return setAdminConfig({ path: data.path, apiPrefix: data.apiPrefix });
  } catch {
    return null;
  }
}

export async function fetchStaffAdminEntry(): Promise<AdminConfig | null> {
  if (activeConfig) return activeConfig;
  try {
    const res = await fetch(withApiBase('/api/auth/admin-entry'), { credentials: 'include' });
    if (!res.ok) return null;
    const data = (await res.json()) as { path?: string; apiPrefix?: string };
    if (!data.path || !data.apiPrefix) return null;
    return setAdminConfig({ path: data.path, apiPrefix: data.apiPrefix });
  } catch {
    return null;
  }
}
