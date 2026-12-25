import { createElement, Fragment, type ReactNode } from 'react';

/** What an equation is drawn with. Anything else that comes out of it is left out. */
const TAGS = new Set(
  (
    'math semantics mrow mi mo mn ms mtext mspace msup msub msubsup mfrac msqrt mroot munder ' +
    'mover munderover mtable mtr mtd mstyle mpadded mphantom mmultiscripts mprescripts none menclose'
  ).split(' '),
);
const ATTRIBUTES = new Set(
  (
    'mathvariant displaystyle scriptlevel stretchy fence separator symmetric largeop movablelimits ' +
    'accent accentunder lspace rspace minsize maxsize width height depth voffset linethickness ' +
    'columnalign rowalign columnspacing rowspacing columnlines rowlines columnspan rowspan notation mathcolor'
  ).split(' '),
);

const partsOf = (element: Element): ReactNode[] =>
  [...element.childNodes].map((node, at) => {
    if (node.nodeType === Node.TEXT_NODE) {
      return node.textContent;
    }
    return node instanceof Element ? partOf(node, at) : null;
  });

function partOf(element: Element, key: number): ReactNode {
  const tag = element.localName;
  if (tag === 'span') {
    return createElement(Fragment, { key }, ...partsOf(element));
  }
  if (tag === 'annotation' || tag === 'annotation-xml') {
    return null;
  }
  // Never silently lose part of a formula. PageMath shows the source if we cannot draw it.
  if (!TAGS.has(tag)) {
    throw new Error('Unsupported math element');
  }
  const known = [...element.attributes].filter(({ name }) => ATTRIBUTES.has(name));
  const attributes = Object.fromEntries(known.map(({ name, value }) => [name, value]));
  return createElement(tag, { key, ...attributes }, ...partsOf(element));
}

/**
 * An equation as the browser's own math, or null when it cannot be read. It is made of parts that
 * are known here, one by one, and never put into the page as HTML. The program that reads it is
 * large, so it comes only with a page that has one.
 */
export async function equationOf(tex: string): Promise<ReactNode> {
  const { default: katex } = await import('katex');
  try {
    const drawn = katex.renderToString(tex, {
      output: 'mathml',
      strict: 'ignore',
      trust: false,
      maxExpand: 200,
      maxSize: 20,
    });
    const { body } = new DOMParser().parseFromString(drawn, 'text/html');
    return createElement(Fragment, null, ...partsOf(body));
  } catch {
    return null;
  }
}
