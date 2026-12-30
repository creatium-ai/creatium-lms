import { type PageBlock } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { br, check, li, link, ol, p, tasks, text, ul } from '../../markdown/__tests__/forms.js';
import { blocksOf } from './read.js';

const heading = (level: 2 | 3, value: string): PageBlock => ({
  type: 'heading',
  attrs: { level },
  content: [text(value)],
});
const quote = (...content: ReturnType<typeof p>[]): PageBlock => ({ type: 'blockquote', content });
const EMPTY = { type: 'paragraph' as const };
const a = p(text('a'));
const b = p(text('b'));
const c = p(text('c'));

describe('what assistants write in their own way', () => {
  it.each<[string, string, PageBlock[]]>([
    ['nothing', ' \n\n', []],
    ['stars for a list', '* a\n* b', [ul(li(a), li(b))]],
    ['plus signs for a list', '+ a\n+ b', [ul(li(a), li(b))]],
    ['another sign for the list in it', '- a\n  * b', [ul(li(a, ul(li(b))))]],
    ['numbers with a bracket', '1) a\n2) b', [ol(li(a), li(b))]],
    ['the number 1 each time', '1. a\n1. b', [ol(li(a), li(b))]],
    ['empty lines in a list', '- a\n\n- b\n\n\n- c', [ul(li(a), li(b), li(c))]],
    ['empty lines in a numbered list', '1. a\n\n2. b', [ol(li(a), li(b))]],
    ['a numbered list that starts again', '1. a\n2. b\n\n1. c', [ol(li(a), li(b)), ol(li(c))]],
    ['a list with another sign', '- a\n\n* b', [ul(li(a)), ul(li(b))]],
    ['a list right under words', 'a\n- b\n- c', [a, ul(li(b), li(c))]],
    ['two spaces under a number', '1. a\n  - b\n    - c', [ol(li(a, ul(li(b, ul(li(c))))))]],
    ['four spaces under a dash', '- a\n    - b\n- c', [ul(li(a, ul(li(b))), li(c))]],
    ['tabs under a dash', '- a\n\t- b\n\t\t- c', [ul(li(a, ul(li(b, ul(li(c))))))]],
    ['a list one space in', ' - a\n - b', [ul(li(a), li(b))]],
    ['a wide list', '-   a\n\n    b', [ul(li(a, b))]],
    ['a large X in a box', '- [X] a', [tasks(check(true, a))]],
    ['stars and boxes', '* [ ] a\n* [x] b', [tasks(check(false, a), check(true, b))]],
    ['only a box', '- [ ]\n- [x] b', [tasks(check(false, EMPTY), check(true, b))]],
    ['a box on some of the items', '- [x] a\n- b\n- c', [tasks(check(true, a)), ul(li(b), li(c))]],
    ['a word in square brackets', '- [y] a', [ul(li(p(text('[y] a'))))]],
    ['a box right against a word', '- [x]a', [ul(li(p(text('[x]a'))))]],
    ['an item without words', '- a\n-', [ul(li(a), li({ type: 'paragraph' }))]],
    ['an item over two lines', '- a\n  b\nc', [ul(li(p(text('a b c'))))]],
    ['words over two lines', 'a\n  b', [p(text('a b'))]],
    ['two spaces for a break', 'a  \nb', [p(text('a'), br, text('b'))]],
    ['a quote over two lines', '> a\nb\n>c', [quote(p(text('a b c')))]],
    ['Windows line ends', '## a\r\n\r\n- a\r\n- b\r\n', [heading(2, 'a'), ul(li(a), li(b))]],
    ['a mark at the start of the file', '\ufeff## a', [heading(2, 'a')]],
    ['the first level for sections', '# a\n\n### b', [heading(2, 'a'), heading(3, 'b')]],
    ['headings deeper than there are', '#### a\n\n###### b', [heading(3, 'a'), heading(3, 'b')]],
    ['a heading that is closed', '## a ##', [heading(2, 'a')]],
    ['a heading without empty lines', 'a\n## b\nc', [a, heading(2, 'b'), c]],
    ['other lines', '***\n\n_ _ _\n\na\n***', [...lines(2), a, ...lines(1)]],
    ['the whole answer in a fence', '```markdown\n## a\n\nb\n```\n', [heading(2, 'a'), b]],
    ['a fence without a name', '\n```\na\n```', [a]],
    ['a fence of more signs', '~~~~md\r\na\r\n~~~~', [a]],
    ['an address by itself', '<https://e.org/a>', [p(link('https://e.org/a', 'https://e.org/a'))]],
    ['an address that is not written out', '[a](https://E.org)', [p(link('a', 'https://e.org/'))]],
    ['spaces around an address', '[a]( https://e.org/ )', [p(link('a', 'https://e.org/'))]],
    ['signs written as names', 'R&amp;D &lt;3 &#233;', [p(text('R&D <3 é'))]],
    ['a hash without a space', '#1 of 5', [p(text('#1 of 5'))]],
  ])('%s', (_, markdown, blocks) => {
    expect(blocksOf(markdown)).toEqual(blocks);
  });

  it.each<[string, ReturnType<typeof p>]>([
    ['_a_', p(text('a', 'italic'))],
    ['__a__', p(text('a', 'bold'))],
    ['___a___', p(text('a', 'bold', 'italic'))],
    ['***a** b*', p(text('a', 'bold', 'italic'), text(' b', 'italic'))],
    ['**a _b_**', p(text('a ', 'bold'), text('b', 'bold', 'italic'))],
    ['**[a](https://e.org/)**', p(boldLink('a'))],
    ['5 * 3 * 2', p(text('5 * 3 * 2'))],
    ['a 5* and a 3* hotel', p(text('a 5* and a 3* hotel'))],
    ['snake_case_name', p(text('snake_case_name'))],
    ['C++ and ++i', p(text('C++ and ++i'))],
    ['**a', p(text('**a'))],
    ['***a**', p(text('*'), text('a', 'bold'))],
    ['*++*++', p(text('*++*++'))],
    ['~5 min', p(text('~5 min'))],
    ['a < b > c', p(text('a < b > c'))],
    ['the ` sign', p(text('the ` sign'))],
    ['[x] done', p(text('[x] done'))],
    ['C:\\temp', p(text('C:\\temp'))],
  ])('reads the signs in %s', (markdown, block) => {
    expect(blocksOf(markdown)).toEqual([block]);
  });
});

function lines(count: number): PageBlock[] {
  return Array.from({ length: count }, () => ({ type: 'horizontalRule' }));
}

function boldLink(value: string) {
  return {
    type: 'text' as const,
    text: value,
    marks: [
      { type: 'bold' as const },
      { type: 'link' as const, attrs: { href: 'https://e.org/' } },
    ],
  };
}
