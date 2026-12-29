import { ContentUrl } from '@open-lms/contracts';
import { isVideoPage, playsInFrame } from '../../../../_ui/embed-address';
import { linkInstead, type Filled, type Typed } from './link-shown';

export const PAGE_COPY = {
  note: 'This is the address of a video page, not of a video file, so it cannot play here.',
  link: 'Make it a link',
  refused: 'Make this a link, or give the address of the video file itself.',
  fileNeeded: 'Give the address of the video file itself.',
} as const;

/** Whether an address is a video that a course page of this LMS can play. */
export function isVideo(typed: string): boolean {
  const url = ContentUrl.safeParse(typed.trim()).data;
  return (
    url !== undefined &&
    url.startsWith('https:') &&
    new URL(url).hostname !== window.location.hostname &&
    playsInFrame(url)
  );
}

/** Whether an address ends in the name of a video file, which this LMS then plays by itself. */
export function isVideoFile(typed: string): boolean {
  const url = ContentUrl.safeParse(typed.trim()).data;
  return url !== undefined && playsInFrame(url) && !isVideoPage(url);
}

type Given = Pick<Typed, 'kind' | 'url'>;
/** What it opens as it is saved, whatever that is. */
type Saved = { kind: string; url?: string | null } | null | undefined;

/** Whether a page that shows a video was given where a video file is asked for. */
export function isPageForFile({ kind, url }: Given): boolean {
  const address = kind === 'video' ? ContentUrl.safeParse(url.trim()).data : undefined;
  return address !== undefined && isVideoPage(address);
}

/** What was saved so stays, and the rest of it can still be changed. */
export const refusesPage = (now: Given, saved: Saved): boolean =>
  isPageForFile(now) && !(saved?.kind === now.kind && saved.url === now.url.trim());

/** What to say of it at the address. Its type can be fixed, and then only a file will do. */
export const pageError = (now: Given, saved: Saved, isFixed = false): { url?: string } =>
  refusesPage(now, saved) ? { url: isFixed ? PAGE_COPY.fileNeeded : PAGE_COPY.refused } : {};

/** The video as a link: on the course page where it is known to play there, else in a new tab. */
export const asVideoLink = <T extends Typed>(filled: Filled<T>): Filled<T> =>
  linkInstead(filled, {
    activity: 'video',
    openIn: isVideo(filled.values.url) ? 'frame' : 'tab',
  });
