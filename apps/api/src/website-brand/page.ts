import { attributeOf, elementsOf, treeOf, wordsOf, type Element } from './elements.js';

export interface Page {
  /** The addresses of the style sheets it links, in order. */
  sheets: string[];
  /** Its own `<style>` blocks. */
  styles: string[];
  themeColor?: string;
}

const isForPrint = (element: Element) => attributeOf(element, 'media')?.trim() === 'print';

function sheetOf(link: Element, base: string): string | undefined {
  const kinds = (attributeOf(link, 'rel') ?? '').toLowerCase().split(/\s+/);
  const isUsed = kinds.includes('stylesheet') && !kinds.includes('alternate') && !isForPrint(link);
  return isUsed ? URL.parse(attributeOf(link, 'href') ?? '', base)?.href : undefined;
}

type Read = (element: Element, page: Page, base: string) => void;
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
export function pageOf({ url, text }: { url: string; text: string }): Page {
  const page: Page = { sheets: [], styles: [] };
  for (const element of elementsOf(treeOf(text))) {
    READ.get(element.tagName)?.(element, page, url);
  }
  return page;
}
