// Cut before anything else, so no pattern below runs over more than this.
const MOST_READ = 2000;

// Written with a scheme, with www, or as a host and a path. "Node.js" alone stays.
const LINKS = [
  /\b[a-z][a-z0-9+.-]{0,20}:\/\/\S*/giu,
  /\b(?:javascript|data|mailto|tel|vbscript):\S+/giu,
  /\bwww\.\S+/giu,
  /\b[\w-]{1,63}(?:\.[\w-]{1,63}){0,4}\.[a-z]{2,24}\/\S*/giu,
  /[\w.+-]{1,64}@[\w-]{1,63}(?:\.[\w-]{1,63}){1,4}/gu,
];
const TAGS = /<[^<>]*>/gu;
const ANGLES = /[<>]/gu;
// Control and format characters: line breaks, zero-width ones, those that turn text around, and
// the invisible copies of letters. Then what is left of a broken pair.
const HIDDEN = /[\p{Cc}\p{Cf}\p{Co}\p{Cn}\p{Zl}\p{Zp}\u{FE00}-\u{FE0F}\u{E0100}-\u{E01EF}]/gu;
const LONE_HALVES = /\p{Cs}/gu;
const SPACES = /\s+/gu;

// By whole characters, so an emoji is never cut in half.
const cut = (text: string, most: number): string => [...text].slice(0, most).join('').trimEnd();

/**
 * What a coach wrote, made safe to keep and to hand to the next one: one line of plain text with no
 * links, no tags and nothing hidden, at most `most` characters. Null when nothing is left. It cannot
 * make the text true or harmless, so whoever reads it still treats it as data.
 */
export function cleanText(text: string | null | undefined, most: number): string | null {
  if (!text) {
    return null;
  }
  // Joined first: a hidden character inside a link must not carry it past the patterns.
  const whole = text.slice(0, MOST_READ).normalize('NFKC').slice(0, MOST_READ);
  const shown = whole.replace(SPACES, ' ');
  const visible = shown.replace(HIDDEN, '').replace(LONE_HALVES, '');
  const unlinked = LINKS.reduce((all, link) => all.replace(link, ' '), visible.replace(TAGS, ' '));
  const plain = unlinked.replace(ANGLES, ' ').replace(SPACES, ' ').trim();
  return cut(plain, most) || null;
}
