import { vimeoPlayer } from './vimeo';

/** Files that a browser plays by itself. */
const FILE = /\.(?:mp4|m4v|webm)$/i;
const VIDEO_ID = /^[\w-]{11}$/;
const PLAYLIST = 'videoseries';
/** YouTube's own words where a video's ID goes, and as long as one. They need the rest of the address. */
const WORDS = new Set([PLAYLIST, 'live_stream']);
const LIST_ID = /^[\w-]+$/;
const YOUTUBE = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com']);
const PLAYER = 'https://www.youtube.com/embed/';
const PLAYERS = new Set([...YOUTUBE, 'www.youtube-nocookie.com']);
const VIDEO_PAGES = new Set([...PLAYERS, 'youtu.be', 'vimeo.com', 'www.vimeo.com']);
const VIMEO_PLAYER = 'player.vimeo.com';
/** "90", "90s" or "1h2m3s", as YouTube writes where to start. */
const START = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/;
const MINUTE = 60;
const HOUR = 3600;
/** No video is longer. A later start is a slip. */
const LONGEST = 24 * HOUR;

const videoId = (text: string | null | undefined): string | null =>
  text && VIDEO_ID.test(text) && !WORDS.has(text) ? text : null;

/** The video of a page that YouTube lets nobody frame, or null for any other address. */
function watched({ hostname, pathname, searchParams }: URL): string | null {
  const [first, second] = pathname.split('/').filter(Boolean);
  if (hostname === 'youtu.be') {
    return videoId(first);
  }
  if (!YOUTUBE.has(hostname)) {
    return null;
  }
  if (first === 'watch') {
    return videoId(searchParams.get('v'));
  }
  return first === 'shorts' || first === 'live' ? videoId(second) : null;
}

function startOf({ searchParams }: URL): number {
  const [, hours, minutes, seconds] =
    START.exec(searchParams.get('t') ?? searchParams.get('start') ?? '') ?? [];
  const start = Number(hours ?? 0) * HOUR + Number(minutes ?? 0) * MINUTE + Number(seconds ?? 0);
  return start <= LONGEST ? start : 0;
}

/** What a frame shows of an address: the player of a YouTube or Vimeo page, which refuses one. */
export function frameAddress(address: string): string {
  const url = new URL(address);
  // An address that is the player already keeps what was set in it.
  const vimeo = url.hostname === VIMEO_PLAYER ? null : vimeoPlayer(url);
  if (vimeo !== null) {
    return vimeo;
  }
  const id = watched(url);
  if (id === null) {
    return address;
  }
  const start = startOf(url);
  return `${PLAYER}${id}${start > 0 ? `?start=${start}` : ''}`;
}

/** An address that is known to play inside a frame. Many other sites refuse to be framed. */
export function playsInFrame(address: string): boolean {
  const { hostname, pathname } = new URL(frameAddress(address));
  const player = PLAYERS.has(hostname) || hostname === VIMEO_PLAYER;
  return FILE.test(pathname) || (player && /^\/(?:embed|video)\//.test(pathname));
}

/** A page about a video, or its player, where no video file is. Vimeo gives files at other paths. */
export function isVideoPage(address: string): boolean {
  const { hostname, pathname } = new URL(address);
  if (FILE.test(pathname)) {
    return false;
  }
  return hostname === VIMEO_PLAYER
    ? pathname.startsWith('/video/')
    : VIDEO_PAGES.has(hostname) && pathname !== '/';
}

/** The page of a playlist's player. A channel's live stream has no such page, so it stays. */
function playlistPage(address: string, { searchParams }: URL): string {
  const list = searchParams.get('list');
  return list && LIST_ID.test(list) ? `https://www.youtube.com/playlist?list=${list}` : address;
}

/** What a new tab opens of an address: the page of a YouTube player, which plays only in a frame. */
export function tabAddress(address: string): string {
  const url = new URL(address);
  const [first, second] = url.pathname.split('/').filter(Boolean);
  if (!PLAYERS.has(url.hostname) || first !== 'embed') {
    return address;
  }
  if (second === PLAYLIST) {
    return playlistPage(address, url);
  }
  const id = videoId(second);
  if (id === null) {
    return address;
  }
  const start = startOf(url);
  return `https://www.youtube.com/watch?v=${id}${start > 0 ? `&t=${start}` : ''}`;
}
