import { attributeOf, elementsOf, isWithin, wordsOf, type Element } from './elements.js';

const NAMED = ['id', 'class', 'alt', 'src', 'aria-label', 'title'];
const saysLogo = (element: Element): boolean =>
  NAMED.some((name) => /logo|brand/i.test(attributeOf(element, name) ?? ''));
const isTop = (element: Element): boolean =>
  element.tagName === 'header' ||
  element.tagName === 'nav' ||
  /(^|[\s_-])(header|navbar|masthead|topbar)/i.test(attributeOf(element, 'class') ?? '');

/** The home link at the top of a page has the logo in it, whatever it is called. */
function isHomeLink(element: Element, base: URL): boolean {
  const href = element.tagName === 'a' ? attributeOf(element, 'href') : undefined;
  const url = href === undefined ? null : URL.parse(href, base);
  return (
    !!href?.trim() &&
    !/^[?#]/.test(href.trim()) &&
    url?.origin === base.origin &&
    /^\/([a-z]{2}(-[a-z]{2})?\/?)?$/i.test(url.pathname)
  );
}

const CONTROL =
  /search|menu|log[ _-]?in|sign[ _-]?in|account|cart|basket|profile|user|arrow|next|previous/i;
const CONTROLS = new Set(['button', 'search']);
const CONTROL_NAMES = [...NAMED, 'href', 'action', 'name'];

function isControl(element: Element): boolean {
  const role = attributeOf(element, 'role');
  if (CONTROLS.has(element.tagName) || CONTROLS.has(role ?? '')) {
    return true;
  }
  if (element.tagName !== 'form' && element.tagName !== 'a') {
    return false;
  }
  if (CONTROL_NAMES.some((name) => CONTROL.test(attributeOf(element, name) ?? ''))) {
    return true;
  }
  return hasControlLabel(element);
}

function hasControlLabel(element: Element): boolean {
  for (const child of elementsOf(element)) {
    if (child.tagName === 'input' && attributeOf(child, 'type') === 'search') {
      return true;
    }
    if (CONTROL.test(wordsOf(child))) {
      return true;
    }
  }
  return false;
}

/** Prefer a named logo in the home link, then the home link, then a named logo. */
export function logoRank(element: Element, base: URL): number | undefined {
  if (!isWithin(element, isTop)) {
    return undefined;
  }
  const isNamed = isWithin(element, saysLogo);
  if (isWithin(element, (one) => isHomeLink(one, base))) {
    return isNamed ? 0 : 1;
  }
  if (!isNamed || (!saysLogo(element) && isWithin(element, isControl))) {
    return undefined;
  }
  return 2;
}
