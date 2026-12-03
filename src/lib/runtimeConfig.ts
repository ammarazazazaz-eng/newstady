/**
 * Resolves static asset URLs, REST API endpoints, and WebSocket URLs
 * cleanly across root hosting (Cloud Run, Vercel, local dev) and
 * subpath deployments (such as GitHub Pages `/repo-name/`).
 */

export function assetUrl(relativePath: string): string {
  const clean = relativePath.replace(/^\/+/, '');
  const base = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');
  return `${base}/${clean}`;
}

export function apiUrl(path: string): string {
  const clean = path.startsWith('/') ? path : `/${path}`;
  const configured = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
  return configured ? `${configured}${clean}` : clean;
}

export function wsUrl(path = '/ws'): string {
  const clean = path.startsWith('/') ? path : `/${path}`;
  const configured = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
  if (configured) {
    return `${configured.replace(/^http/, 'ws')}${clean}`;
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}${clean}`;
}
