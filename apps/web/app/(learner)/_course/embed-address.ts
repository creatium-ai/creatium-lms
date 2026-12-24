const VIDEO_ID = /^[\w-]{11}$/;
const YOUTUBE = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com']);
const PLAYER = 'https://www.youtube.com/embed/';
const PLAYERS = new Set([...YOUTUBE, 'www.youtube-nocookie.com']);
/** "90", "90s" or "1h2m3s", as YouTube writes where to start. */
const START = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/;
const MINUTE = 60;
const HOUR = 3600;

const videoId = (text: string | null | undefined): string | null =>
  text && VIDEO_ID.test(text) ? text : null;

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
  return Number(hours ?? 0) * HOUR + Number(minutes ?? 0) * MINUTE + Number(seconds ?? 0);
}

/** What a frame shows of an address: the player of a YouTube link, whose own page refuses one. */
export function frameAddress(address: string): string {
  const url = new URL(address);
  const id = watched(url);
  if (id === null) {
    return address;
  }
  const start = startOf(url);
  return `${PLAYER}${id}${start > 0 ? `?start=${start}` : ''}`;
}

/** What a new tab opens of an address: the page of a YouTube player, which plays only in a frame. */
export function tabAddress(address: string): string {
  const url = new URL(address);
  const [first, second] = url.pathname.split('/').filter(Boolean);
  const id = PLAYERS.has(url.hostname) && first === 'embed' ? videoId(second) : null;
  if (id === null) {
    return address;
  }
  const start = startOf(url);
  return `https://www.youtube.com/watch?v=${id}${start > 0 ? `&t=${start}` : ''}`;
}
