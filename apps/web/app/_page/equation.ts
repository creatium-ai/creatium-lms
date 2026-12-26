import { createElement, Fragment, type ReactNode } from 'react';

/** What an equation is drawn with. Anything else that comes out of it is left out. */
const TAGS = new Set(
  (
    'math semantics mrow mi mo mn ms mtext mspace msup msub msubsup mfrac msqrt mroot munder ' +
    'mover munderover mtable mtr mtd mstyle mpadded mphantom mmultiscripts mprescripts none'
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

// MathML Core ignores most mathvariant values. Preserve the actual letter instead.
const START: Record<string, number> = {
  bold: 0x1d400,
  script: 0x1d49c,
  fraktur: 0x1d504,
  'double-struck': 0x1d538,
};

function styledLetter(variant: string, text: string): string {
  const start = START[variant];
  if (typeof start === 'number' && /^[A-Za-z]$/.test(text)) {
    const index = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'.indexOf(text);
    const letter = String.fromCodePoint(start + index);
    if (letter.normalize('NFKC') === text) {
      return letter;
    }
    // The earlier letterlike symbols, e.g. the real numbers, have their own code points.
    const legacy: Record<string, string> = {
      'double-struck': '\u2102\u210d\u2115\u2119\u211a\u211d\u2124',
      script: '\u212c\u2130\u2131\u210b\u2110\u2112\u2133\u211b\u212f\u210a\u2134',
      fraktur: '\u212d\u210c\u2111\u211c\u2128',
    };
    const symbol = [...(legacy[variant] ?? '')].find((c) => c.normalize('NFKC') === text);
    if (symbol) {
      return symbol;
    }
  }
  throw new Error('Unsupported math variant');
}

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
  return mathPart(element, key);
}

function mathPart(element: Element, key: number): ReactNode {
  const tag = element.localName;
  // Browsers can omit borders entirely. Show the source instead of an unmarked array.
  if (
    ['columnlines', 'rowlines'].some((name) =>
      /solid|dashed/.test(element.getAttribute(name) ?? ''),
    )
  ) {
    throw new Error('Unsupported math rule');
  }
  const variant = element.getAttribute('mathvariant');
  if (variant && variant !== 'normal' && variant !== 'italic') {
    if (tag !== 'mi' || element.childElementCount) {
      throw new Error('Unsupported math style');
    }
    return createElement(
      'mi',
      { key, mathvariant: 'normal' },
      styledLetter(variant, element.textContent ?? ''),
    );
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
