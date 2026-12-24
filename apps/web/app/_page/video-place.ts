import { frameOrigin } from '../(learner)/_practice/messages';

/** How a video in a page is shown: by the browser's own player, in a frame, or not at all. */
export type VideoPlace =
  { kind: 'file' | 'frame'; src: string; isPlayer: boolean } | { kind: 'none' };

const FILE = /\.(mp4|webm|m4v|mov)$/i;
const YOUTUBE = new Set(['youtube.com', 'm.youtube.com', 'youtube-nocookie.com', 'youtu.be']);
const YOUTUBE_ID = /^[\w-]{6,20}$/;
const YOUTUBE_PATH = /^\/(?:embed|shorts|live)\/([^/]+)/;
const VIMEO = /^\/(?:video\/)?(\d{5,12})(?:\/([0-9a-f]{6,20}))?\/?$/;

const hostOf = ({ hostname }: URL): string => hostname.replace(/^www\./, '');

/** "1m30s", "90s" or "90", as the share button writes where to start. */
function startOf(time: string | null): string {
  const [, minutes = '0', seconds = '0'] =
    /^(?:(\d{1,3})m)?(?:(\d{1,5})s?)?$/.exec(time ?? '') ?? [];
  const start = Number(minutes) * 60 + Number(seconds);
  return start > 0 ? `?start=${start}` : '';
}

/** The player of a page that is watched on YouTube. That page itself refuses to be framed. */
function youtube(url: URL): string | null {
  if (!YOUTUBE.has(hostOf(url))) {
    return null;
  }
  const { pathname, searchParams } = url;
  const id =
    hostOf(url) === 'youtu.be'
      ? pathname.slice(1)
      : (searchParams.get('v') ?? YOUTUBE_PATH.exec(pathname)?.[1] ?? '');
  const start = startOf(searchParams.get('t') ?? searchParams.get('start'));
  return YOUTUBE_ID.test(id) ? `https://www.youtube-nocookie.com/embed/${id}${start}` : null;
}

function vimeo(url: URL): string | null {
  const isVimeo = ['vimeo.com', 'player.vimeo.com'].includes(hostOf(url));
  const [, id, secret = url.searchParams.get('h')] = isVimeo
    ? (VIMEO.exec(url.pathname) ?? [])
    : [];
  return id
    ? `https://player.vimeo.com/video/${id}${secret ? `?h=${encodeURIComponent(secret)}` : ''}`
    : null;
}

/** Where a video is played from. Only https, and never this very site. */
export function videoPlace(address: string, ownOrigin: string): VideoPlace {
  if (!address.startsWith('https:') || frameOrigin(address, ownOrigin) === null) {
    return { kind: 'none' };
  }
  const url = new URL(address);
  if (FILE.test(url.pathname)) {
    return { kind: 'file', src: url.href, isPlayer: true };
  }
  const player = youtube(url) ?? vimeo(url);
  return { kind: 'frame', src: player ?? url.href, isPlayer: player !== null };
}
