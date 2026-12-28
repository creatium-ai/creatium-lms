import { colorOf, isColorful } from './color.js';
import { LONGEST_ADDRESS } from './address.js';
import { attributeOf, elementsOf, treeOf, wordsOf, type Element } from './elements.js';

/** For each kind of thing a page can say, so that what is kept of it is always small. */
export const MOST = { sheets: 8, style: 1_000_000, color: 100 } as const;

export interface Page {
  /** The addresses of the style sheets it links, in order. */
  sheets: string[];
  /** What is in its own `<style>` blocks. */
  style: string;
  themeColor?: string;
  maskColor?: string;
}

const isForPrint = (element: Element) => attributeOf(element, 'media')?.trim() === 'print';

function sheetOf(link: Element, base: string): string | undefined {
  const kinds = (attributeOf(link, 'rel') ?? '').toLowerCase().split(/\s+/);
  const isUsed = kinds.includes('stylesheet') && !kinds.includes('alternate') && !isForPrint(link);
  return isUsed ? URL.parse(attributeOf(link, 'href') ?? '', base)?.href : undefined;
}

function tintOf(element: Element, name: string) {
  const color = colorOf(attributeOf(element, name)?.slice(0, MOST.color) ?? '');
  return color && isColorful(color) ? color : undefined;
}

type Read = (element: Element, page: Page, base: string) => void;
const READ = new Map<string, Read>([
  [
    'link',
    (element, page, base) => {
      if (attributeOf(element, 'rel')?.toLowerCase().trim() === 'mask-icon') {
        page.maskColor ??= tintOf(element, 'color');
      }
      const isRoom = page.sheets.length < MOST.sheets;
      const sheet = isRoom ? sheetOf(element, base) : undefined;
      if (sheet && sheet.length <= LONGEST_ADDRESS && !page.sheets.includes(sheet)) {
        page.sheets.push(sheet);
      }
    },
  ],
  [
    'style',
    (element, page) => {
      const room = MOST.style - page.style.length;
      if (!isForPrint(element) && room > 0) {
        page.style += `${wordsOf(element)}\n`.slice(0, room);
      }
    },
  ],
  [
    'meta',
    (element, page) => {
      const isDark = attributeOf(element, 'media')?.toLowerCase().includes('dark');
      if (attributeOf(element, 'name')?.toLowerCase() === 'theme-color' && !isDark) {
        page.themeColor ??= tintOf(element, 'content');
      }
    },
  ],
]);

/** What a page says about its looks. It is only read: nothing in it runs. */
export function pageOf({ url, text }: { url: string; text: string }): Page {
  const page: Page = { sheets: [], style: '' };
  for (const element of elementsOf(treeOf(text))) {
    READ.get(element.tagName)?.(element, page, url);
  }
  return page;
}
