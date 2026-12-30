import { webUrl } from './address.ts';

/** Where the button to another LMS stands: beside the site's own account menu on Home, else the corner. */
export function switchPlace(
  url: string,
  home: string,
  title = '',
): 'corner' | 'beside' | undefined {
  const page = webUrl(url);
  const site = new URL(home);
  if (!page) {
    return;
  }
  if (page.origin !== site.origin || /^\/(?:auth|sign-in|sign-up)(?:\/|$)/.test(page.pathname)) {
    return 'corner';
  }
  // A company's own address is its sign-in page until someone signs in.
  if (/^Sign (?:in|up)\b/.test(title)) {
    return 'corner';
  }
  const path = page.pathname.replace(/\/$/, '');
  return ['', '/learner', site.pathname.replace(/\/$/, '')].includes(path) ? 'beside' : undefined;
}
