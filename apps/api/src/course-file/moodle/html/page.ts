import { randomUUID } from 'node:crypto';
import { type PageBlock, type PageDoc, PageDocInput } from '@open-lms/contracts';
import { hasTooManyValues } from '../../../http/json-values.js';
import {
  attributeOf,
  elementsOf,
  type Node,
  wholeTreeOf,
} from '../../../website-brand/elements.js';
import { withPictures } from '../../pages.js';
import { type Around, Flow } from './flow.js';
import { textsOf } from './lines.js';

/** How Moodle says what a text is written in. The others are HTML. */
const PLAIN = ['2', '4'];
const AUTO = '0';
/** Characters of one text. Styles and the like make it longer than the page it becomes. */
const MAX_HTML = 1_000_000;
/** What a tree holds at most. Counted first, so that no larger one is made. */
const MAX_TAGS = 20_000;

const ESCAPES: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;' };
const lineBreaks = (text: string): string => text.replace(/\r\n|[\r\n]/g, '<br>');

/** A text of Moodle as HTML, whichever way it was written. Markdown stays as it was typed. */
function htmlOf(text: string, format: string): string {
  if (PLAIN.includes(format)) {
    return lineBreaks(text.replace(/[&<>]/g, (sign) => ESCAPES[sign]));
  }
  return format === AUTO ? lineBreaks(text) : text;
}

/** A text as a tree, or undefined when it is longer or deeper than one page can be. */
export function readText(text: string, format: string): Node | undefined {
  const isTooLong = text.length > MAX_HTML || text.split('<').length > MAX_TAGS;
  return isTooLong ? undefined : wholeTreeOf(htmlOf(text, format));
}

/** The addresses of all pictures in a text, each once. */
export const picturesOf = (tree: Node): string[] => [
  ...new Set(
    [...elementsOf(tree)]
      .filter(({ tagName }) => tagName === 'img')
      .map((element) => attributeOf(element, 'src') ?? ''),
  ),
];

const blocksOf = (tree: Node, around: Around): PageBlock[] =>
  new Flow(around).read('childNodes' in tree ? tree.childNodes : []);

/**
 * The text as a page, with the names of its pictures in the course file where their ids come.
 * `empty` when it shows nothing, `too_long` when no page can
 * hold it all.
 */
export function pageOf(tree: Node, around: Around): PageDoc | 'empty' | 'too_long' {
  const content = blocksOf(tree, around);
  if (content.length === 0) {
    return 'empty';
  }
  const page: PageDoc = { type: 'doc', content };
  const isFine =
    !hasTooManyValues(page) &&
    PageDocInput.safeParse(withPictures(page, () => randomUUID())).success;
  return isFine ? page : 'too_long';
}

/** Only the words of a text, one for each line. */
export function linesOf(text: string, format: string, onLost: () => void): string[] {
  const tree = readText(text, format);
  if (!tree) {
    onLost();
    return [];
  }
  return textsOf(blocksOf(tree, { pictureAt: () => undefined, onLost }));
}
