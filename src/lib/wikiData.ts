/**
 * The knowledge base as the app shows it: one flat list of articles.
 *
 * `GET getWikiData` does not send that. It sends the category tree
 * (`WikiCategory::with('folder.article.writer')`):
 *
 *   [{ id, name, folder: [{ id, name, article: [{ id, name, article, writer, … }] }] }]
 *
 * so an article's title is `name`, its body is `article`, and its folder and
 * category are its parents. Reading those rows as articles made `folder` an
 * array, and `folder.trim()` crashed the Wiki view.
 */

export interface WikiArticle {
  id: number;
  title: string;
  content: string;
  category: string;
  folder: string;
  writer?: { name: string; email: string };
  created_at: string;
  updated_at: string;
}

interface RawArticle {
  id?: unknown;
  name?: unknown;
  article?: unknown;
  writer?: unknown;
  created_at?: unknown;
  updated_at?: unknown;
}

interface RawFolder {
  name?: unknown;
  article?: unknown;
}

interface RawCategory {
  name?: unknown;
  folder?: unknown;
}

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

const list = <T>(value: unknown): T[] =>
  Array.isArray(value) ? (value.filter((v) => v && typeof v === 'object') as T[]) : [];

function writerOf(value: unknown): WikiArticle['writer'] {
  if (!value || typeof value !== 'object') return undefined;
  const { name, email } = value as { name?: unknown; email?: unknown };
  return text(name) ? { name: text(name), email: text(email) } : undefined;
}

/** Flattens the category → folder → article tree into articles. */
export function flattenWikiData(data: unknown): WikiArticle[] {
  const articles: WikiArticle[] = [];
  for (const category of list<RawCategory>(data)) {
    for (const folder of list<RawFolder>(category.folder)) {
      for (const article of list<RawArticle>(folder.article)) {
        articles.push({
          id: Number(article.id),
          title: text(article.name),
          content: text(article.article),
          category: text(category.name).trim(),
          folder: text(folder.name).trim(),
          writer: writerOf(article.writer),
          created_at: text(article.created_at),
          updated_at: text(article.updated_at),
        });
      }
    }
  }
  return articles;
}
