const rawBase = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

export const API_BASE_URL: string = /^https?:\/\//i.test(rawBase) ? rawBase : '';

/**
 * Resolves a backend API path against VITE_API_BASE_URL when the frontend is
 * hosted separately (e.g., Render Static Site), or keeps same-origin `/api/...`
 * paths in local dev and unified deployments.
 */
export function apiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) {
    return path;
  }
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return API_BASE_URL ? `${API_BASE_URL}${normalized}` : normalized;
}
