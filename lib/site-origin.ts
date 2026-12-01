import 'server-only';

/** Indirizzo pubblico del sito: SITE_URL su Render, altrimenti quello della richiesta (sviluppo locale). */
export function siteOrigin(request: Request) {
  const configured = process.env.SITE_URL?.trim().replace(/\/+$/, '');
  return configured || new URL(request.url).origin;
}
