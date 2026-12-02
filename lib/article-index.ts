import 'server-only';
import { createHash } from 'node:crypto';
import { readArticles } from './article-archive';
import { visibleSections } from './visible-articles';
import { embed } from './ai';

// Articoli scritti dagli admin come fonte dell'assistente AI.
// Sono pochi e cambiano spesso: si indicizzano in memoria e si ricalcolano solo i pezzi modificati.
// Solo gli articoli che un utente può leggere (niente sezioni o articoli nascosti).

const CHUNK_SIZE = 1200;
const MAX_CACHED_VECTORS = 5000;

export type ArticleChunk = { articleId: string; title: string; sectionTitle: string; text: string; embedText: string };
export type ArticleHit = ArticleChunk & { score: number };

const vectors = new Map<string, number[]>();
const keyOf = (text: string) => createHash('sha256').update(text).digest('hex');

/** Testo leggibile: senza la formattazione dell'editor (grassetti, link, titoli). */
function plainText(value: unknown) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/<\/?u>/gi, '')
    .replace(/\*\*([\s\S]+?)\*\*/g, '$1')
    .replace(/\*([^*\n]+)\*/g, '$1')
    .replace(/^\s*#{1,3}\s+/gm, '')
    .replace(/^\s*---+\s*$/gm, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Divide un articolo in pezzi di circa CHUNK_SIZE caratteri, tagliando tra i paragrafi. */
function split(text: string) {
  const pieces: string[] = [];
  let current = '';
  for (const paragraph of text.split(/\n(?=\S)/)) {
    if (current && current.length + paragraph.length > CHUNK_SIZE) { pieces.push(current.trim()); current = ''; }
    if (paragraph.length > CHUNK_SIZE) {
      for (let start = 0; start < paragraph.length; start += CHUNK_SIZE - 150) pieces.push(paragraph.slice(start, start + CHUNK_SIZE).trim());
      continue;
    }
    current += `${paragraph}\n`;
  }
  if (current.trim()) pieces.push(current.trim());
  return pieces.filter(piece => piece.length >= 20);
}

/** Pezzi degli articoli visibili agli utenti, con il titolo che li accompagna. */
export async function articleChunks(): Promise<ArticleChunk[]> {
  const { sections } = await readArticles();
  const chunks: ArticleChunk[] = [];
  for (const section of visibleSections(sections ?? [])) {
    if (section.hidden === true) continue;
    const sectionTitle = typeof section.title === 'string' ? section.title : section.id;
    for (const article of section.subsections as Array<{ id: string; title: string; content: string; description?: string }>) {
      const body = [plainText(article.description), plainText(article.content)].filter(Boolean).join('\n');
      for (const text of split(body)) {
        chunks.push({ articleId: article.id, title: article.title, sectionTitle, text, embedText: `${sectionTitle} › ${article.title}\n${text}` });
      }
    }
  }
  return chunks;
}

const cosine = (a: number[], b: number[]) => {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
};

/** Pezzi più vicini alla domanda per significato. Calcola i vettori solo per i pezzi nuovi o modificati. */
export async function searchArticles(question: number[], limit: number): Promise<ArticleHit[]> {
  const chunks = await articleChunks();
  const missing = chunks.filter(chunk => !vectors.has(keyOf(chunk.embedText)));
  if (missing.length) {
    if (vectors.size + missing.length > MAX_CACHED_VECTORS) vectors.clear();
    const computed = await embed(missing.map(chunk => chunk.embedText));
    missing.forEach((chunk, index) => vectors.set(keyOf(chunk.embedText), computed[index]));
  }
  return chunks
    .map(chunk => ({ ...chunk, score: cosine(question, vectors.get(keyOf(chunk.embedText))!) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

/** Ricerca per parole, quando l'AI non è disponibile. */
export async function searchArticlesByWords(words: string[], limit: number): Promise<ArticleHit[]> {
  if (!words.length) return [];
  const chunks = await articleChunks();
  return chunks
    .map(chunk => {
      const haystack = chunk.embedText.toLowerCase();
      return { ...chunk, score: words.filter(word => haystack.includes(word)).length };
    })
    .filter(hit => hit.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

/** Per il pannello admin: quanti articoli e pezzi usa l'assistente. */
export async function articleIndexStatus() {
  const chunks = await articleChunks();
  return { articles: new Set(chunks.map(chunk => chunk.articleId)).size, chunks: chunks.length };
}
