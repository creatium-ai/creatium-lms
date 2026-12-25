const PLAYER = 'player.vimeo.com';
const HOSTS = new Set(['vimeo.com', 'www.vimeo.com', PLAYER]);
/** A video's number, maybe after its channel, and then the key of an unlisted one. */
const PATH = /^\/(?:video\/|channels\/[\w-]+\/)?(\d{5,12})(?:\/([0-9a-f]{6,20}))?\/?$/;

/** The player of a video on Vimeo, whose own page refuses to be framed. Null for any other address. */
export function vimeoPlayer({ hostname, pathname, searchParams }: URL): string | null {
  const [, id, key = searchParams.get('h')] = HOSTS.has(hostname)
    ? (PATH.exec(pathname) ?? [])
    : [];
  return id ? `https://${PLAYER}/video/${id}${key ? `?h=${encodeURIComponent(key)}` : ''}` : null;
}
