import { readContent } from './storage';

import type { SectionTab } from './section-tabs';

export type ArticleSection = {
  id: string;
  hidden?: boolean;
  sectionTabs?: SectionTab[];
  subsections: Array<{ id: string; title: string; content: string; hidden?: boolean; tabId?: string }>;
  documents?: Array<{ tabId?: string }>;
  showcaseVideos?: Array<{ tabId?: string }>;
  [key: string]: unknown;
};

export async function readArticles() {
  const { data, etag } = await readContent<{ sections?: ArticleSection[] }>('articles');
  if (!data) return { sections: null, etag: null };
  if (!Array.isArray(data.sections)) throw new Error('Invalid shared article data');
  return { sections: data.sections, etag };
}
