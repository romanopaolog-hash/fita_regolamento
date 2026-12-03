// Versione del sito attualmente pubblicata: cambia a ogni pubblicazione su Render (commit del deploy).
// In locale, o se la variabile manca, vale l'ora di avvio del server, che cambia anch'essa a ogni avvio.
const STARTED = new Date().toISOString();

export function GET() {
  const version = process.env.RENDER_GIT_COMMIT?.slice(0, 12) || STARTED;
  return Response.json({ version }, { headers: { 'Cache-Control': 'no-store, max-age=0' } });
}
