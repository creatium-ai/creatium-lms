import {
  type PageBlock,
  type PageInline,
  type PageList,
  type PageMark,
  type PageParagraph,
} from '@open-lms/contracts';

export type Pick = (below: number) => number;

/** The same numbers for the same seed, so a page that fails can be made again. */
export function picker(seed: number): Pick {
  let state = seed * 2_654_435_761;
  return (below) => {
    state = (Math.imul(state ^ (state >>> 15), 2_246_822_519) + 3_266_489_917) >>> 0;
    return ((state ^ (state >>> 13)) >>> 0) % below;
  };
}

const WORDS = [
  'plain',
  'two words',
  '*',
  '**x',
  '_a_',
  '# no',
  '- no',
  '1. no',
  '> no',
  '[a](b)',
  '](',
  '![',
  '\\',
  '`c`',
  '&amp;',
  '<br>',
  '++',
  '~~',
  '---',
  '|--|',
  'é\u{1f600}',
  '(',
  '"',
];
const LINKS = ['https://e.org/', 'https://e.org/a_(b)?c=1&copy;=2#*d*', 'http://e.org/x%20y'];
const MARKS = ['bold', 'italic', 'underline'] as const;
const PICTURE = 'a3f1c2d4-0000-4000-8000-000000000001';

function marksOf(pick: Pick): PageMark[] {
  const marks: PageMark[] = MARKS.filter(() => pick(3) === 0).map((type) => ({ type }));
  return pick(5) === 0
    ? [...marks, { type: 'link', attrs: { href: LINKS[pick(LINKS.length)] } }]
    : marks;
}

/** As the editor keeps it: neighbors never wear the same marks, or they would be one text. */
function words(pick: Pick): PageInline[] {
  const all: PageInline[] = [
    pick(8) === 0 ? { type: 'hardBreak' } : { type: 'text', text: 'word' },
  ];
  let before = '[]';
  for (let left = 1 + pick(6); left > 0; left -= 1) {
    const marks = marksOf(pick);
    const wears = JSON.stringify(marks);
    if (pick(6) === 0) {
      all.push({ type: 'hardBreak' });
      before = '';
    } else if (wears !== before) {
      const text = WORDS[pick(WORDS.length)];
      all.push({ type: 'text', text, ...(marks.length > 0 && { marks }) });
      before = wears;
    }
  }
  return all;
}

const paragraph = (pick: Pick) =>
  pick(8) === 0
    ? { type: 'paragraph' as const }
    : { type: 'paragraph' as const, content: words(pick) };

type Part = PageParagraph | PageList;

function list(pick: Pick, depth: number): PageList {
  const parts = (): Part[] => {
    const all: Part[] = pick(6) === 0 && depth < 5 ? [] : [paragraph(pick)];
    if (depth < 5 && (all.length === 0 || pick(3) === 0)) {
      all.push(list(pick, depth + 1));
    }
    if (pick(5) === 0) {
      all.push(paragraph(pick));
    }
    return all;
  };
  const items = Array.from({ length: 1 + pick(3) }, parts);
  if (pick(3) === 0) {
    return {
      type: 'taskList',
      content: items.map((content) => ({
        type: 'taskItem',
        attrs: { checked: pick(2) === 0 },
        content,
      })),
    };
  }
  return {
    type: pick(2) === 0 ? 'bulletList' : 'orderedList',
    content: items.map((content) => ({ type: 'listItem', content })),
  };
}

const BLOCKS: ((pick: Pick) => PageBlock)[] = [
  paragraph,
  (pick) => ({ type: 'heading', attrs: { level: pick(2) === 0 ? 2 : 3 }, content: words(pick) }),
  (pick) => list(pick, 1),
  (pick) => ({
    type: 'blockquote',
    content: Array.from({ length: 1 + pick(3) }, () => paragraph(pick)),
  }),
  () => ({ type: 'horizontalRule' }),
  (pick) => ({
    type: 'image',
    attrs: { pictureId: PICTURE, alt: pick(3) === 0 ? '' : WORDS[pick(WORDS.length)] },
  }),
  (pick) => ({ type: 'video', attrs: { url: LINKS[pick(2)] } }),
];

const isList = (block: PageBlock | undefined): boolean =>
  block?.type === 'bulletList' || block?.type === 'orderedList' || block?.type === 'taskList';

/** A page with everything a page can have, nested, and full of words that look like Markdown. */
export function madeUpPage(seed: number): PageBlock[] {
  const pick = picker(seed);
  const blocks: PageBlock[] = [];
  for (let left = 1 + pick(8); left > 0; left -= 1) {
    const block = BLOCKS[pick(BLOCKS.length)](pick);
    if (isList(block) && isList(blocks.at(-1))) {
      blocks.push({ type: 'horizontalRule' });
    }
    blocks.push(block);
  }
  return blocks;
}
