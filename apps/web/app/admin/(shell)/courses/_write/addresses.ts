import { ContentUrl, embedAddress, isEmbedCode, PageVideoUrl } from '@open-lms/contracts';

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
