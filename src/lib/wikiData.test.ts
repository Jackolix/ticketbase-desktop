import { describe, expect, it } from 'vitest';

import { flattenWikiData } from './wikiData';

describe('flattenWikiData', () => {
  it('turns the category tree into articles with their folder and category', () => {
    const articles = flattenWikiData([
      {
        id: 1,
        name: 'Anleitung ',
        folder: [
          {
            id: 7,
            name: ' Netzwerk',
            article: [
              {
                id: 42,
                name: 'VPN-Zugang einrichten',
                article: '<p>Schritt 1</p>',
                writer: { name: 'Anna Weber', email: 'a@example.test' },
                created_at: '2026-01-04T09:00:00.000000Z',
                updated_at: null,
              },
            ],
          },
        ],
      },
    ]);

    expect(articles).toEqual([
      {
        id: 42,
        title: 'VPN-Zugang einrichten',
        content: '<p>Schritt 1</p>',
        category: 'Anleitung',
        folder: 'Netzwerk',
        writer: { name: 'Anna Weber', email: 'a@example.test' },
        created_at: '2026-01-04T09:00:00.000000Z',
        updated_at: '',
      },
    ]);
  });

  it('tolerates missing levels and non-string fields', () => {
    expect(flattenWikiData(null)).toEqual([]);
    expect(flattenWikiData([{ name: 'Leer' }, { name: 'X', folder: [{ name: 'Y' }] }])).toEqual([]);

    const [article] = flattenWikiData([
      { name: 5, folder: [{ name: null, article: [{ id: '3', name: 7, article: null, writer: null }] }] },
    ]);
    expect(article).toMatchObject({ id: 3, title: '', content: '', category: '', folder: '' });
    expect(article.writer).toBeUndefined();
  });
});
