import { pageColors } from './paste-colors';
import { codeLines, lineLooks } from './paste-lines';
import { wordLooks } from './paste-looks';
import { wearStyles } from './paste-styles';
import { plainTables } from './paste-tables';
import { dropUnseen } from './paste-unseen';

/**
 * What is pasted, before the editor reads it. The editor takes only what a page can hold, so this
 * is about the places where another program writes a thing in a way of its own.
 */

/** Google Docs puts everything it copies in one `<b>` that is not bold. */
function unwrapDocs(body: HTMLElement): void {
  for (const wrapper of body.querySelectorAll('b[id^="docs-internal-guid"]')) {
    wrapper.replaceWith(...wrapper.childNodes);
  }
}

/** A link is underlined as it is, and says so in Google Docs. That is not an underline. */
function plainLinks(body: HTMLElement): void {
  for (const part of body.querySelectorAll<HTMLElement>('a, a *')) {
    part.style.removeProperty('text-decoration');
    part.style.removeProperty('text-decoration-line');
    if (part.tagName === 'U') {
      part.replaceWith(...part.childNodes);
    }
  }
}

const LIST_LINE = /mso-list:\s*l\d+\s+level(\d+)/i;
const MARK = 'span[style*="mso-list:Ignore" i], span[style*="mso-list: Ignore" i]';
const NUMBERED = /^\s*\(?(?:\d+|[a-z]{1,4})[.)]/i;

interface Line {
  line: Element;
  level: number;
  tag: 'ol' | 'ul';
}

/** Word writes a list as paragraphs that carry their bullet as text. */
function lineOf(line: Element): Line | null {
  const level = Number(LIST_LINE.exec(line.getAttribute('style') ?? '')?.[1] ?? 0);
  if (level === 0) {
    return null;
  }
  const mark = line.querySelector(MARK);
  const tag = NUMBERED.test(mark?.textContent ?? '') ? 'ol' : 'ul';
  mark?.remove();
  return { line, level, tag };
}

/** The list a line goes into: one that is open at its level, or a new one. */
function listAt(open: HTMLElement[], { line, level, tag }: Line): HTMLElement {
  open.length = Math.min(open.length, level);
  const last = open.at(-1);
  if (last && open.length === level) {
    return last;
  }
  const list = line.ownerDocument.createElement(tag);
  const home = last?.lastElementChild;
  if (home) {
    home.append(list);
  } else {
    line.before(list);
  }
  open.push(list);
  return list;
}

function wordLists(body: HTMLElement): void {
  const open: HTMLElement[] = [];
  for (const line of body.querySelectorAll('p, h1, h2, h3, h4, h5, h6')) {
    const found = lineOf(line);
    if (!found) {
      open.length = 0;
      continue;
    }
    const item = line.ownerDocument.createElement('li');
    listAt(open, found).append(item);
    const text = line.ownerDocument.createElement('p');
    text.append(...line.childNodes);
    item.append(text);
    line.remove();
  }
}

const BLOCKS = 'p, div, ul, ol, table, h1, h2, h3, h4, h5, h6, pre, blockquote';

/** White space beside a paragraph or a list, which is not a space between two words. */
const isGap = (node: ChildNode): boolean =>
  node.nodeType === Node.TEXT_NODE &&
  node.textContent?.trim() === '' &&
  [node.previousSibling, node.nextSibling].some(
    (beside) => beside instanceof Element && beside.matches(BLOCKS),
  );

/** The line breaks between the parts of a table. The editor would make an empty line of one. */
function tableGaps(body: HTMLElement): void {
  for (const part of body.querySelectorAll('table, colgroup, thead, tbody, tfoot, tr')) {
    part.replaceChildren(...part.children);
  }
  for (const cell of body.querySelectorAll('td, th')) {
    [...cell.childNodes].filter(isGap).forEach((gap) => gap.remove());
  }
}

/** Read as a document of its own, where nothing in it runs or loads. */
const readPage = (html: string): Document => new DOMParser().parseFromString(html, 'text/html');
const bodyOf = (html: string): HTMLElement => readPage(html).body;

/** Pages and mails also hold pictures that nobody sees, to count who reads them. */
const isSeen = (picture: Element): boolean =>
  !['width', 'height'].some((side) => /^[01]$/.test(picture.getAttribute(side) ?? ''));

/** Whether pictures are left out: they are on another site, or in a file only the writer has. */
export const losesPictures = (html: string): boolean =>
  [...bodyOf(html).querySelectorAll('img')].some(isSeen);

/** Whether a page has nothing for a reader, as the code that puts a video on a page. */
export function showsNothing(html: string): boolean {
  const body = bodyOf(html);
  dropUnseen(body);
  return body.textContent.trim() === '' && !body.querySelector('img, hr');
}

/** Takes the line along that held only pictures. */
function dropPictures(body: HTMLElement): void {
  for (const picture of body.querySelectorAll('img')) {
    const line = picture.closest('p');
    picture.remove();
    if (line?.textContent.trim() === '' && !line.querySelector('img')) {
      line.remove();
    }
  }
}

/** What an editor for code, or a box of code on a page, puts around the letters. */
const AROUND_CODE = /^(?:META|STYLE|DIV|SPAN|PRE|CODE|BR|FONT|P|B)$/;

/** The words of something pasted, when they may be code that only has the colors of its editor. */
export function codeIn(html: string): string | null {
  const body = bodyOf(html);
  const isOurs = body.querySelector('[data-pm-slice]') !== null;
  const parts = [...body.querySelectorAll('*')];
  return !isOurs && parts.every(({ tagName }) => AROUND_CODE.test(tagName))
    ? body.textContent
    : null;
}

/** A heading is heavy by itself. Said again, each of its words would be bold as well. */
function plainHeadings(body: HTMLElement): void {
  for (const heading of body.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6')) {
    heading.style.removeProperty('font-weight');
  }
}

/** What a page of another program looks like, said the way the editor reads it. */
function readLooks(page: Document): void {
  const { body } = page;
  wearStyles(page);
  dropUnseen(body);
  plainHeadings(body);
  codeLines(body);
}

export function preparePaste(html: string) {
  const page = readPage(html);
  const { body } = page;
  // What comes from a page of ours says its looks itself.
  const isOurs = body.querySelector('[data-pm-slice]') !== null;
  if (!isOurs) {
    readLooks(page);
  }
  dropPictures(body);
  unwrapDocs(body);
  plainLinks(body);
  wordLists(body);
  tableGaps(body);
  if (!isOurs) {
    pageColors(body);
    wordLooks(body);
  }
  const converted = plainTables(body);
  if (!isOurs) {
    lineLooks(body);
  }
  return { html: body.innerHTML, converted };
}

/** The picture files in what was pasted or dropped. */
export const picturesIn = (data: DataTransfer | null): File[] =>
  [...(data?.files ?? [])].filter(({ type }) => type.startsWith('image/'));
