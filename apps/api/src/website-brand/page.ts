import { parse, type DefaultTreeAdapterTypes } from 'parse5';
import { type TextFile } from './website-files.js';

type Node = DefaultTreeAdapterTypes.Node;
type Element = DefaultTreeAdapterTypes.Element;

export interface Page {
  /** The style sheets it links, in order. */
  sheets: URL[];
  /** Its own `<style>` blocks. */
  styles: string[];
  themeColor?: string;
}

const attributeOf = ({ attrs }: Element, name: string): string | undefined =>
  attrs.find((one) => one.name === name)?.value;

/** Every element in the order of the page. A list, not a recursion: a page can be very deep. */
function* elementsOf(root: Node): Generator<Element> {
  const waiting: Node[] = [root];
  for (let node = waiting.pop(); node; node = waiting.pop()) {
    if ('tagName' in node) {
      yield node;
    }
    if ('childNodes' in node) {
      for (let at = node.childNodes.length - 1; at >= 0; at -= 1) {
        waiting.push(node.childNodes[at]);
      }
    }
  }
}

const wordsOf = ({ childNodes }: Element): string =>
  childNodes.map((node) => ('value' in node ? node.value : '')).join('');

const isForPrint = (element: Element) => attributeOf(element, 'media')?.trim() === 'print';

function sheetOf(link: Element, base: URL): URL | null {
  const kinds = (attributeOf(link, 'rel') ?? '').toLowerCase().split(/\s+/);
  const isUsed = kinds.includes('stylesheet') && !kinds.includes('alternate') && !isForPrint(link);
  return isUsed ? URL.parse(attributeOf(link, 'href') ?? '', base) : null;
}

type Read = (element: Element, page: Page, base: URL) => void;
const READ = new Map<string, Read>([
  [
    'link',
    (element, page, base) => {
      const sheet = sheetOf(element, base);
      if (sheet) {
        page.sheets.push(sheet);
      }
    },
  ],
  [
    'style',
    (element, page) => {
      if (!isForPrint(element)) {
        page.styles.push(wordsOf(element));
      }
    },
  ],
  [
    'meta',
    (element, page) => {
      const isDark = attributeOf(element, 'media')?.includes('dark');
      if (attributeOf(element, 'name')?.toLowerCase() === 'theme-color' && !isDark) {
        page.themeColor ??= attributeOf(element, 'content');
      }
    },
  ],
]);

/** What a page says about its looks. It is only read: nothing in it runs. */
export function pageOf({ url, text }: TextFile): Page {
  const page: Page = { sheets: [], styles: [] };
  for (const element of elementsOf(parse(text))) {
    READ.get(element.tagName)?.(element, page, url);
  }
  return page;
}
