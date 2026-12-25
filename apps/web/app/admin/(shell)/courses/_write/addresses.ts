import { ContentUrl, embedAddress, isEmbedCode, PageVideoUrl } from '@open-lms/contracts';
import { isVideoPage, playsInFrame } from '../../../../_ui/embed-address';
import { frameOrigin } from '../../../../_ui/frame-policy';

const HAS_SCHEME = /^[a-z][a-z\d+.-]*:/i;

/** An address as typed, with `https://` put before one that has no scheme. Null when it is none. */
export function linkOf(typed: string): string | null {
  const text = typed.trim();
  const url = ContentUrl.safeParse(HAS_SCHEME.test(text) ? text : `https://${text}`);
  return url.success && new URL(url.data).hostname.includes('.') ? url.data : null;
}

/** The address of a video: a link, or the one inside a pasted embed code. */
export function videoOf(typed: string): string | null {
  const address = isEmbedCode(typed) ? embedAddress(typed) : linkOf(typed);
  const url = PageVideoUrl.safeParse(address ?? '');
  return url.success ? url.data : null;
}

/** The address of another site to show in the page. Never this one: it would run as its reader. */
export function embedOf(typed: string, ownOrigin = window.location.origin): string | null {
  const address = videoOf(typed);
  return address !== null && frameOrigin(address, ownOrigin) !== null ? address : null;
}

/** What an address becomes on the page: a known video plays, and another site has a frame. */
export const framedPart = (url: string) =>
  isVideoPage(url) || playsInFrame(url)
    ? { type: 'video', attrs: { url } }
    : { type: 'embed', attrs: { url, title: new URL(url).hostname.replace(/^www\./, '') } };
