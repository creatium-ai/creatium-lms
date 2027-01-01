import type { PageBlock, PageDoc } from '@open-lms/contracts';
import { expect, it } from 'vitest';
import { placesOf } from '../term-places';

const term = (name: string) => ({ id: name, term: name, meaning: `About ${name}` });
const text = (words: string, mark?: object) => ({
  ...{ type: 'text', text: words },
  ...(mark ? { marks: [mark] } : {}),
});
const line = (...content: object[]) => ({ type: 'paragraph', content }) as PageBlock;
const pageOf = (...content: PageBlock[]): PageDoc => ({ type: 'doc', content });

/** What is marked in a page, with the term that explains it. */
const marked = (doc: PageDoc, ...names: string[]) =>
  [...placesOf(doc, names.map(term)).values()].flatMap((pieces) =>
    pieces.flatMap((piece) => (typeof piece === 'string' ? [] : [[piece.words, piece.term.id]])),
  );

it('marks a term where the page says it first, in any spelling', () => {
  const doc = pageOf(line(text('The MARGIN is thin. A margin grows.')), line(text('margin')));
  expect(marked(doc, 'Margin')).toEqual([['MARGIN', 'Margin']]);
});

it('loses none of the words around it', () => {
  const doc = pageOf(line(text('Net sales, then margin.')));
  const [pieces = []] = placesOf(doc, [term('margin'), term('net  sales')]).values();
  const words = pieces.map((piece) => (typeof piece === 'string' ? piece : piece.words));
  expect(words).toEqual(['Net sales', ', then ', 'margin', '.']);
});

it('marks whole words only, and the longer term before a shorter one', () => {
  expect(marked(pageOf(line(text('A marginal über-gain'))), 'margin', 'ber')).toEqual([]);
  expect(marked(pageOf(line(text('The gross margin'))), 'margin', 'gross margin')).toEqual([
    ['gross margin', 'gross margin'],
  ]);
});

it('reads a term as plain words, whatever is in it', () => {
  const doc = pageOf(line(text('We use C++ (a.b) and x-ray/y [z] a|b.')));
  const names = ['C++', '(a.b)', 'x-ray/y', '[z]', 'a|b'];
  expect(marked(doc, ...names).map(([words]) => words)).toEqual(names);
  expect(marked(pageOf(line(text('aXb'))), 'a.b')).toEqual([]);
});

it('leaves titles, links and code as they are', () => {
  const doc = pageOf(
    { type: 'heading', attrs: { level: 2 }, content: [text('Margin')] } as PageBlock,
    line(text('margin', { type: 'link', attrs: { href: 'https://example.test' } })),
    line(text('margin', { type: 'code' })),
  );
  expect(marked(doc, 'margin')).toEqual([]);
});

it('marks nothing without terms', () => {
  expect(placesOf(pageOf(line(text('margin'))), []).size).toBe(0);
});
