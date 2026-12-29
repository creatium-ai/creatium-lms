import { rulesOf } from './css.js';
import { attributeOf, elementsOf, treeOf, wordsOf, type Element } from './elements.js';

const SHAPES = new Set([
  ...['svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'defs'],
  ...['linearGradient', 'radialGradient', 'stop', 'clipPath', 'mask', 'symbol', 'use'],
]);
/** How a shape is painted: also read from `style` and from the drawing's own classes. */
const PAINT = new Set([
  ...['fill', 'fill-opacity', 'fill-rule', 'clip-rule', 'clip-path', 'mask', 'opacity', 'stroke'],
  ...['stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-opacity'],
  ...['stroke-dasharray', 'stop-color', 'stop-opacity', 'color', 'display'],
]);
const FORM = new Set([
  ...['id', 'd', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'fx', 'fy'],
  ...['width', 'height', 'points', 'transform', 'offset', 'viewBox', 'preserveAspectRatio'],
  ...['gradientUnits', 'gradientTransform', 'spreadMethod', 'clipPathUnits', 'maskUnits'],
]);
const MOST_CHARACTERS = 200_000;
const MOST_SHAPES = 3000;
/** Each may show another that shows others: a few dozen would draw millions of shapes. */
const MOST_USES = 8;
const MOST_STYLE = 50_000;
const DEEPEST = 40;
/** The only thing a drawing may point at is a part of itself. */
const OWN_PART = /^#[\w-]+$/;
const OWN_URL = /url\(\s*["']?#[\w-]+["']?\s*\)/gi;
/** Colors and moves. Any other, such as `image-set("...")`, may load something. */
const CALLS = new Set([
  ...['rgb', 'rgba', 'hsl', 'hsla', 'matrix', 'translate', 'scale', 'rotate', 'skewx', 'skewy'],
]);
const ADDRESS = /:|\\/;

function staysInside(value: string): boolean {
  const rest = value.replace(OWN_URL, '');
  const calls = [...rest.matchAll(/([\w-]*)\s*\(/g)];
  return !ADDRESS.test(rest) && calls.every(([, name]) => CALLS.has(name.toLowerCase()));
}

type Paints = Map<string, [string, string][]>;
/** A path may be long; no color is. */
const LONGEST_PAINT = 200;

interface Drawing {
  paints: Paints;
  /** How many characters it may still become. */
  room: number;
}

const escaped = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

/** The last rule of each `.name { fill: ... }` in the drawing: many tools save colors like that. */
function paintsOf(root: Element): Paints {
  const paints: Paints = new Map();
  for (const element of elementsOf(root)) {
    if (element.tagName === 'style') {
      for (const { selector, sets } of rulesOf(wordsOf(element).slice(0, MOST_STYLE))) {
        for (const name of selector.split(',').map((one) => one.trim())) {
          paints.set(name, sets);
        }
      }
    }
  }
  return paints;
}

function attributesOf(element: Element, paints: Paints): string {
  const kept = new Map<string, string>();
  const paint = (sets: readonly [string, string][]) =>
    sets
      .filter(([name, value]) => PAINT.has(name) && value.length <= LONGEST_PAINT)
      .forEach(([name, value]) => kept.set(name, value));
  for (const { name, value } of element.attrs) {
    if (PAINT.has(name) || FORM.has(name)) {
      kept.set(name, value);
    } else if (name === 'href' && OWN_PART.test(value)) {
      kept.set(name, value);
    }
  }
  const names = attributeOf(element, 'class')?.split(/\s+/) ?? [];
  names.forEach((name) => paint(paints.get(`.${name}`) ?? []));
  paint(rulesOf(`a{${attributeOf(element, 'style') ?? ''}}`).flatMap(({ sets }) => sets));
  return [...kept]
    .filter(([, value]) => staysInside(value))
    .map(([name, value]) => ` ${name}="${escaped(value)}"`)
    .join('');
}

function drawn(element: Element, drawing: Drawing, depth: number): string {
  if (!SHAPES.has(element.tagName) || depth > DEEPEST || drawing.room < 0) {
    return '';
  }
  const attributes = attributesOf(element, drawing.paints);
  drawing.room -= attributes.length;
  const inside = element.childNodes
    .map((node) => ('tagName' in node ? drawn(node, drawing, depth + 1) : ''))
    .join('');
  return `<${element.tagName}${attributes}>${inside}</${element.tagName}>`;
}

/** Of the longest side, in pixels. A larger drawing is shown smaller. */
const MOST_SIDE = 2000;
const PAINTED = /<(path|rect|circle|ellipse|line|polyline|polygon)\b/;

/** A size of its own, which a browser asks of a drawing before it can turn it into pixels. */
function sizeOf(svg: Element, forIcon: boolean): string | undefined {
  const box = (attributeOf(svg, 'viewBox') ?? '').split(/[\s,]+/).map(Number);
  const [width, height] = [attributeOf(svg, 'width'), attributeOf(svg, 'height')].map((size) =>
    /^[\d.]+(px)?$/.test(size ?? '') ? Number.parseFloat(size ?? '') : 0,
  );
  const [w, h] = width > 0 && height > 0 ? [width, height] : [box[2], box[3]];
  if (forIcon && (w !== h || w < 32)) {
    return undefined;
  }
  const scale = Math.min(1, MOST_SIDE / Math.max(w, h));
  // One that is all but a line, or has no size at all, is no logo.
  const isShown = w * scale >= 1 && h * scale >= 1;
  return isShown ? ` width="${w * scale}" height="${h * scale}"` : undefined;
}

/**
 * A drawing made anew from its shapes and colors only. What is not on the lists above is left
 * out: scripts, handlers, links, text, pictures inside it and everything loaded from elsewhere.
 */
export function cleanSvg(svg: Element, forIcon = false): string | undefined {
  const size = sizeOf(svg, forIcon);
  const shapes = [...elementsOf(svg)];
  const uses = shapes.filter(({ tagName }) => tagName === 'use');
  if (size === undefined || shapes.length > MOST_SHAPES || uses.length > MOST_USES) {
    return undefined;
  }
  const own = svg.attrs.filter(({ name }) => name !== 'width' && name !== 'height');
  const drawing = { paints: paintsOf(svg), room: MOST_CHARACTERS };
  const text = drawn({ ...svg, attrs: own }, drawing, 0);
  const isDrawing = drawing.room >= 0 && PAINTED.test(text) && text.length <= MOST_CHARACTERS;
  return isDrawing
    ? text.replace('<svg', `<svg xmlns="http://www.w3.org/2000/svg"${size}`)
    : undefined;
}

/** The same for a file. */
export function cleanSvgFile(text: string, forIcon = false): string | undefined {
  if (text.length > MOST_CHARACTERS) {
    return undefined;
  }
  for (const element of elementsOf(treeOf(text))) {
    if (element.tagName === 'svg') {
      return cleanSvg(element, forIcon);
    }
  }
  return undefined;
}
