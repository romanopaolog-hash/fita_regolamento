import { hasSectionTab } from './section-tabs';
import { isDemoArticle } from './demo-articles';
import type { ArticleSection } from './article-archive';

// Cosa vede un utente (non admin) del portale. Lo stesso filtro decide cosa può usare l'assistente AI:
// sezioni nascoste, articoli nascosti e schede archiviate non sono mai una fonte.

export function visibleSections(sections: ArticleSection[]): ArticleSection[] {
  return sections.map(section => {
    if (section.hidden === true) {
      const { id, title, shortTitle, subtitle, code } = section;
      return { id, title, shortTitle, subtitle, code, hidden: true, subsections: [], documents: [], showcaseVideos: [], officialDocuments: [] };
    }
    return {
      ...section,
      sectionTabs: section.sectionTabs?.filter(tab => !tab.archived),
      subsections: section.subsections.filter(article =>
        !isDemoArticle(article.id) && article.hidden !== true && hasSectionTab(section, 'rules', article)),
      documents: section.documents?.filter(document => hasSectionTab(section, 'materials', document)),
      officialDocuments: officialDocuments(section).filter(item => hasSectionTab(section, 'materials', item)),
      showcaseVideos: section.showcaseVideos?.filter(video => hasSectionTab(section, 'showcase', video)),
    };
  });
}

/** Documenti ufficiali (dall'archivio admin) pubblicati in una sezione: { sourceId, tabId }. */
export type OfficialDocumentLink = { sourceId: string; tabId?: string };
export function officialDocuments(section: ArticleSection): OfficialDocumentLink[] {
  const list = section.officialDocuments;
  return Array.isArray(list) ? list.filter((item): item is OfficialDocumentLink => typeof item?.sourceId === 'string') : [];
}

/** Documenti ufficiali che un admin ha pubblicato in almeno una sezione visibile agli utenti. */
export function publishedSourceIds(sections: ArticleSection[] | null): Set<string> {
  const ids = new Set<string>();
  for (const section of visibleSections(sections ?? [])) {
    if (section.hidden === true) continue;
    for (const item of officialDocuments(section)) ids.add(item.sourceId);
  }
  return ids;
}
