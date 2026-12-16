export function apiUrl(path: string): string {
  const base = process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, '');
  if (base) return `${base}${path.startsWith('/') ? path : `/${path}`}`;
  return `/api/v1${path.startsWith('/') ? path : `/${path}`}`;
}
