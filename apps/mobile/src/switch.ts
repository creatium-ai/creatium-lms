import { webUrl } from './address.ts';

/** Check the header on home pages. Sign-in pages have an empty corner. */
export function switchPlace(
  url: string,
  home: string,
  title = '',
): 'corner' | 'beside' | undefined {
  const corner = 'corner';
  const beside = 'beside';
  const page = webUrl(url);
  const site = new URL(home);
  if (!page) {
    return;
  }
  if (page.origin !== site.origin || /^\/(?:auth|sign-in|sign-up)(?:\/|$)/.test(page.pathname)) {
    return corner;
  }
  const path = page.pathname.replace(/\/$/, '');
  // The last sign-in title can still be present when the learner header appears.
  if (path === '/learner') {
    return beside;
  }
  // A company's own address is its sign-in page until someone signs in, and /admin has one too.
  if (/^(?:Sign (?:in|up)|You are signed out)\b/.test(title)) {
    return corner;
  }
  return ['', '/admin', site.pathname.replace(/\/$/, '')].includes(path) ? beside : undefined;
}

export const switchSize = 40;
const gap = 8;
export type Position = { right?: number; row?: boolean; color?: string };

// The first link holds the logo or name. The phone nav sits below the header.
// On wide screens it moves up beside the logo and needs space too.
const measure = `
  const items = 'nav, a:not(nav a), button, summary, [role="button"]';
  function offset(header) {
    const logo = header.querySelector('a');
    if (!logo) return 0;
    const brand = logo.getBoundingClientRect();
    const middle = brand.top + brand.height / 2;
    let end = brand.right;
    let start = Infinity;
    for (const node of header.querySelectorAll(items)) {
      const box = node.getBoundingClientRect();
      if (!box.width || box.top > middle || box.bottom < middle) continue;
      if (node.matches('nav')) end = Math.max(end, box.right);
      else if (node !== logo) start = Math.min(start, box.left);
    }
    if (start > window.innerWidth) return 0;
    const edge = Math.floor(start);
    return edge - end >= ${switchSize + 2 * gap} ? window.innerWidth - edge + ${gap} : 0;
  }
`;

// Like the account check, send only a canceled top-level navigation.
function headerScript(origin: string, reply: string) {
  return `
    if (location.origin === ${JSON.stringify(origin)}) {
      window.stopLmsHeader?.();
      ${measure}
      let last, header;
      function read() {
        if (!header) return;
        const color = getComputedStyle(header.parentElement).backgroundColor.replaceAll(' ', '');
        const value = offset(header) + '/' + color;
        if (value === last) return;
        last = value;
        location.replace(${JSON.stringify(reply)} + value);
      }
      const sizes = new ResizeObserver(read);
      function watch() {
        header = document.querySelector('[data-menu] > header') || document.querySelector('header');
        changes.disconnect();
        sizes.disconnect();
        changes.observe(header || document.body, { childList: true, subtree: true, attributes: true });
        if (!header) return;
        changes.observe(header.parentElement, { childList: true });
        sizes.observe(header);
        header.querySelectorAll(items).forEach(node => sizes.observe(node));
        read();
      }
      const changes = new MutationObserver(watch);
      window.addEventListener('resize', read);
      window.stopLmsHeader = () => {
        sizes.disconnect();
        changes.disconnect();
        window.removeEventListener('resize', read);
      };
      watch();
    }
    true;
  `;
}

function position(value: string, width: number): Position {
  const match = /^(\d{1,4})\/(rgb\((\d{1,3}),(\d{1,3}),(\d{1,3})\))$/.exec(value);
  if (!match || match.slice(3).some((part) => Number(part) > 255)) {
    return { row: true };
  }
  const right = Number(match[1]);
  if (!right) {
    return { row: true, color: match[2] };
  }
  return right >= gap && right <= width - switchSize - gap
    ? { right, color: match[2] }
    : { row: true };
}

export function headerCheck(width: () => number) {
  let sequence = 0;
  let answer: ((url: string) => boolean) | undefined;
  function watch(url: string, inject: (script: string) => void, show: (spot: Position) => void) {
    const prefix = `lms-check://header/${++sequence}/`;
    const timer = setTimeout(() => show({ row: true }), 500);
    answer = (reply) => {
      if (!reply.startsWith(prefix)) {
        return false;
      }
      clearTimeout(timer);
      show(position(reply.slice(prefix.length), width()));
      return true;
    };
    inject(headerScript(new URL(url).origin, prefix));
    return () => {
      clearTimeout(timer);
      answer = undefined;
    };
  }
  return { watch, headerAnswer: (url: string) => answer?.(url) ?? false };
}
