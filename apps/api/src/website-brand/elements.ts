import { defaultTreeAdapter, parse, type DefaultTreeAdapterTypes } from 'parse5';

export type Node = DefaultTreeAdapterTypes.Node;
export type Element = DefaultTreeAdapterTypes.Element;

/** No browser goes deeper than 512, and the time to read a page grows with the square of it. */
const DEEPEST = 256;
const MOST_ELEMENTS = 20_000;

class Enough extends Error {}

/** `isWhole` is false for a page that is far too deep or too long: the tree ends there. */
function readTree(html: string): { tree: Node; isWhole: boolean } {
  let tree = defaultTreeAdapter.createDocument();
  let depth = 0;
  let elements = 0;
  try {
    const whole = parse(html, {
      treeAdapter: {
        ...defaultTreeAdapter,
        createDocument: () => (tree = defaultTreeAdapter.createDocument()),
        onItemPush: () => {
          depth += 1;
          elements += 1;
          if (depth > DEEPEST || elements > MOST_ELEMENTS) {
            throw new Enough();
          }
        },
        onItemPop: () => {
          depth -= 1;
        },
      },
    });
    return { tree: whole, isWhole: true };
  } catch (error) {
    if (error instanceof Enough) {
      return { tree, isWhole: false };
    }
    throw error;
  }
}

/** A page as a tree. One that is far too deep or too long is read up to there. */
export const treeOf = (html: string): Node => readTree(html).tree;

/** A page as a tree, or undefined where `treeOf` would leave some of it out. */
export function wholeTreeOf(html: string): Node | undefined {
  const { tree, isWhole } = readTree(html);
  return isWhole ? tree : undefined;
}

export const attributeOf = ({ attrs }: Element, name: string): string | undefined =>
  attrs.find((one) => one.name === name)?.value;

export const wordsOf = ({ childNodes }: Element): string =>
  childNodes.map((node) => ('value' in node ? node.value : '')).join('');

/** Every element in the order of the page. A list, not a recursion: a page can be very deep. */
export function* elementsOf(root: Node): Generator<Element> {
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

/** How far up an element is asked about: a logo sits a few steps inside the top of a page. */
const HIGHEST = 12;

/** Whether the element, or one it is in, is like this. */
export function isWithin(element: Element, isLike: (one: Element) => boolean): boolean {
  let node: Node | null = element;
  for (let step = 0; node && 'tagName' in node && step < HIGHEST; step += 1) {
    if (isLike(node)) {
      return true;
    }
    node = node.parentNode;
  }
  return false;
}
