import { describe, expect, it } from 'vitest';
import { CompanyPolicy, CompanyPolicyContent } from '../company-policies.js';
import type { PageBlock, PageDoc } from '../courses/page.js';
import {
  isSamePolicy,
  MAX_POLICY_TEXT,
  pageOfText,
  PolicyDoc,
  PolicyDocInput,
} from '../policy-page.js';

const ID = '5f0c8a52-7c1e-4e0b-9f1d-3a2b4c5d6e7f';
const WEB = 'https://example.test/';
const words = (text: string, ...marks: object[]) => ({
  ...{ type: 'text', text },
  ...(marks.length > 0 ? { marks } : {}),
});
const line = (...content: object[]) => ({ type: 'paragraph', content });
const doc = (...content: object[]) => ({ type: 'doc', content }) as unknown as PageDoc;
const link = (href: string) => doc(line(words('Read', { type: 'link', attrs: { href } })));

const FULL = doc(
  { type: 'heading', attrs: { level: 2, align: 'center' }, content: [words('Rules')] },
  line(words('Always', { type: 'bold' }), { type: 'hardBreak' }, words('be kind')),
  { type: 'bulletList', content: [{ type: 'listItem', content: [line(words('One'))] }] },
  {
    type: 'taskList',
    content: [{ type: 'taskItem', attrs: { checked: false }, content: [line(words('Two'))] }],
  },
  { type: 'blockquote', content: [line(words('Said'))] },
  { type: 'horizontalRule' },
  {
    type: 'table',
    content: [
      { type: 'tableRow', content: [{ type: 'tableCell', content: [line(words('Cell'))] }] },
    ],
  },
);

describe('the page of a policy', () => {
  it('holds words, lists and tables with their look', () => {
    expect(PolicyDocInput.parse(FULL)).toEqual(FULL);
    expect(PolicyDoc.parse(FULL)).toEqual(FULL);
    expect(PolicyDocInput.parse(link(WEB))).toEqual(link(WEB));
  });

  const others: [string, object][] = [
    ['a picture', { type: 'image', attrs: { pictureId: ID, alt: '' } }],
    ['a video', { type: 'video', attrs: { url: WEB } }],
    ['another site', { type: 'embed', attrs: { url: WEB, title: 'Site' } }],
    ['a package', { type: 'package' }],
    ['a button', { type: 'button', attrs: { label: 'Go', url: WEB } }],
    ['contents', { type: 'contents' }],
    ['a note', { type: 'note', content: [line(words('Note'))] }],
    ['a footnote among the words', line({ type: 'footnote', attrs: { text: 'Small' } })],
    ['an equation among the words', line({ type: 'math', attrs: { tex: 'x' } })],
  ];
  it.each(others)('has no place for %s', (_what, part) => {
    const page = doc(line(words('Words')), part);
    expect(PolicyDocInput.safeParse(page).success).toBe(false);
    expect(PolicyDoc.safeParse(page).success).toBe(false);
  });

  it.each([
    ['code', { type: 'html', html: '<script>alert(1)</script>' }],
    ['a style of its own', { ...line(words('A')), attrs: { style: 'position:fixed' } }],
    ['an event', { ...line(words('A')), onclick: 'alert(1)' }],
    ['a color that is code', line(words('A', { type: 'color', attrs: { color: 'url(//x)' } }))],
  ])('refuses %s', (_what, part) => {
    expect(PolicyDocInput.safeParse(doc(part)).success).toBe(false);
  });

  it.each(['javascript:alert(1)', 'data:text/html,x', 'vbscript:x', '//example.test', 'file:///c'])(
    'refuses a link to %s, sent or kept',
    (href) => {
      expect(PolicyDocInput.safeParse(link(href)).success).toBe(false);
      expect(PolicyDoc.safeParse(link(href)).success).toBe(false);
    },
  );

  it('needs words that can be seen, and not too many of them', () => {
    const most = (count: number) => doc(line(words('x'.repeat(count - 1))), line(words('y')));
    expect(PolicyDocInput.safeParse(doc()).success).toBe(false);
    expect(PolicyDocInput.safeParse(doc(line(words(' \u200b ')))).success).toBe(false);
    expect(PolicyDocInput.safeParse(most(MAX_POLICY_TEXT)).success).toBe(true);
    expect(PolicyDocInput.safeParse(most(MAX_POLICY_TEXT + 1)).success).toBe(false);
  });

  it('has no chapters', () => {
    const chapter = { id: ID, title: 'One', content: [] as PageBlock[] };
    const book = { ...FULL, book: { current: ID, chapters: [chapter] } };
    expect(PolicyDocInput.safeParse(book).success).toBe(false);
  });

  it('is never sent on with an address that runs something', () => {
    const shown = (href: string) => ({
      ...{
        id: ID,
        title: 'Rules',
        mustAccept: true,
        version: 1,
        publishedAt: null,
        accepted: 0,
        stoppedAt: null,
      },
      ...{ people: 1, revision: 0, content: { kind: 'page', doc: link(href) } },
    });
    expect(CompanyPolicy.safeParse(shown(WEB)).success).toBe(true);
    expect(CompanyPolicy.safeParse(shown('javascript:alert(1)')).success).toBe(false);
    expect(CompanyPolicyContent.safeParse({ kind: 'page', doc: link('data:x') }).success).toBe(
      false,
    );
  });
});

describe('plain text as a page', () => {
  it('has a paragraph for each part, and keeps every other line end', () => {
    expect(pageOfText('One\nTwo\n \n\n<b>Three</b>')).toEqual(
      doc(line(words('One'), { type: 'hardBreak' }, words('Two')), line(words('<b>Three</b>'))),
    );
  });

  it('keeps the spaces a line starts with, which a page would not show', () => {
    expect(pageOfText('1. Lock\n  a) the screen\n\tb) the door  now')).toEqual(
      doc(
        line(
          words('1. Lock'),
          { type: 'hardBreak' },
          words('\u00a0\u00a0a) the screen'),
          { type: 'hardBreak' },
          words('\u00a0\u00a0\u00a0\u00a0b) the door  now'),
        ),
      ),
    );
  });
});

describe('whether two policies say the same', () => {
  const page = (content: PageDoc) => ({ kind: 'page', doc: content }) as const;
  const text = (words: string) => ({ kind: 'text', text: words }) as const;

  it('does not mind the order the database gives the parts back in', () => {
    const turned = doc({
      content: [{ text: 'Rules', type: 'text' }],
      attrs: { align: 'center', level: 2 },
      type: 'heading',
    });
    const own = doc(FULL.content[0] as object);
    expect(isSamePolicy(page(own), page(turned))).toBe(true);
  });

  it('is the same for text that is now kept as a page', () => {
    expect(isSamePolicy(text('One\n\nTwo'), page(pageOfText('One\n\nTwo')))).toBe(true);
    expect(isSamePolicy(text('One\n\nTwo'), page(pageOfText('One\nTwo')))).toBe(false);
  });

  it('sees a word that is bold now, another order of lines, and another kind', () => {
    const [one, two] = [line(words('One')), line(words('Two'))];
    const bold = line(words('One', { type: 'bold' }));
    expect(isSamePolicy(page(doc(one)), page(doc(bold)))).toBe(false);
    expect(isSamePolicy(page(doc(one, two)), page(doc(two, one)))).toBe(false);
    expect(isSamePolicy(text(WEB), { kind: 'link', url: WEB })).toBe(false);
  });
});
