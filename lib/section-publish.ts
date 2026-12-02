import 'server-only';
import { readArticles, type ArticleSection } from './article-archive';
import { saveContent } from './storage';
import { getSectionTabs } from './section-tabs';
import { officialDocuments } from './visible-articles';
import { supabaseAdmin } from './supabase-admin';
import { SourceError } from './sources';

// Pubblica (o toglie) un documento ufficiale nella scheda Documenti di una sezione del portale,
// direttamente dall'archivio. Scrive nello stesso contenuto condiviso degli articoli, con il
// controllo di versione: se qualcuno ha salvato nel frattempo, rilegge e riprova.

/** Toglie un documento da tutte le sezioni in cui è pubblicato (prima di eliminarlo). */
export async function unpublishEverywhere(sourceId: string, userId: string) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const { sections, etag } = await readArticles();
    if (!sections) return;
    if (!sections.some(section => officialDocuments(section).some(link => link.sourceId === sourceId))) return;
    const updated: ArticleSection[] = sections.map(section => ({
      ...section, officialDocuments: officialDocuments(section).filter(link => link.sourceId !== sourceId),
    }));
    if (await saveContent('articles', { sections: updated, updatedAt: new Date().toISOString() }, etag, userId)) return;
  }
  throw new SourceError('Il portale è stato modificato nello stesso momento: riprova.', 409);
}

export async function setPublication(input: { sourceId: string; sectionId: string; tabId: string; publish: boolean; userId: string }) {
  if (input.publish) {
    const { data, error } = await supabaseAdmin().from('source_versions')
      .select('id').eq('source_id', input.sourceId).eq('status', 'current').limit(1);
    if (error) throw error;
    if (!data?.length) throw new SourceError('Approva prima il documento: solo i documenti in vigore si pubblicano.', 409);
  }

  for (let attempt = 0; attempt < 4; attempt++) {
    const { sections, etag } = await readArticles();
    if (!sections) throw new SourceError('Sezioni del portale non disponibili.', 503);
    const section = sections.find(item => item.id === input.sectionId);
    if (!section) throw new SourceError('Sezione non trovata.', 404);
    const tab = getSectionTabs(section).find(item => item.id === input.tabId && item.kind === 'materials' && !item.archived);
    if (!tab) throw new SourceError('Scheda Documenti non trovata in questa sezione.', 404);

    const links = officialDocuments(section);
    const already = links.some(link => link.sourceId === input.sourceId && (link.tabId ?? 'materials') === tab.id);
    if (input.publish === already) return { changed: false };
    const updatedLinks = input.publish
      ? [...links, { sourceId: input.sourceId, tabId: tab.id }]
      : links.filter(link => !(link.sourceId === input.sourceId && (link.tabId ?? 'materials') === tab.id));
    const updated: ArticleSection[] = sections.map(item => item.id === section.id ? { ...item, officialDocuments: updatedLinks } : item);

    const saved = await saveContent('articles', { sections: updated, updatedAt: new Date().toISOString() }, etag, input.userId);
    if (saved) return { changed: true };
  }
  throw new SourceError('Il portale è stato modificato nello stesso momento: riprova.', 409);
}
