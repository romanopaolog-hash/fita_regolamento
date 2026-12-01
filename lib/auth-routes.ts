import 'server-only';

export const noStore = { 'Cache-Control': 'no-store, max-age=0' };

export function fail(error: string, status: number) {
  return Response.json({ error }, { status, headers: noStore });
}

export function sameOrigin(request: Request) {
  const origin = request.headers.get('origin');
  const host = request.headers.get('host');
  try { return Boolean(origin && host && new URL(origin).host.toLowerCase() === host.toLowerCase()); }
  catch { return false; }
}

export const cleanText = (value: unknown, max: number) =>
  typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, max) : '';

export const validEmail = (value: unknown) =>
  typeof value === 'string' && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

export const MIN_PASSWORD = 10;
export const validPassword = (value: unknown) =>
  typeof value === 'string' && value.length >= MIN_PASSWORD && value.length <= 200;
