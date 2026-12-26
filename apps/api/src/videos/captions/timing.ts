/** When a cue is shown and where: the line with the arrow. */
export interface Timing {
  /** As WebVTT writes it: `00:01:02.500`. */
  start: string;
  end: string;
  /** Where the cue stands, led by a space. Empty for the usual place. */
  settings: string;
}

export const ARROW = '-->';

const TIME = /^(?:(\d{1,3}):)?([0-5]?\d):([0-5]\d)[.,](\d{3})$/;
const PLACE =
  /^(?:align:(?:start|center|end|left|right)|vertical:(?:rl|lr)|size:\d{1,3}(?:\.\d{1,3})?%|position:\d{1,3}(?:\.\d{1,3})?%(?:,(?:line-left|center|line-right))?|line:-?\d{1,4}(?:\.\d{1,3})?%?(?:,(?:start|center|end))?)$/;

interface Moment {
  ms: number;
  text: string;
}

const two = (part: string): string => part.padStart(2, '0');

/** `1:02,500` of SubRip and `01:02.500` of WebVTT, both written one way. */
function momentOf(given: string): Moment | undefined {
  const found = TIME.exec(given);
  if (!found) {
    return undefined;
  }
  const [, hours = '0', minutes, seconds, thousandths] = found;
  const inSeconds = (Number(hours) * 60 + Number(minutes)) * 60 + Number(seconds);
  return {
    ms: inSeconds * 1000 + Number(thousandths),
    text: `${two(hours)}:${two(minutes)}:${seconds}.${thousandths}`,
  };
}

/** Undefined for a line that is no timing, or one that ends before it starts. */
export function timingOf(line: string): Timing | undefined {
  const words = line.trim().split(/\s+/);
  const [from = '', arrow, to = '', ...rest] = words;
  const start = momentOf(from);
  const end = momentOf(to);
  if (!start || !end || arrow !== ARROW || end.ms <= start.ms) {
    return undefined;
  }
  // SubRip has `X1:40` here, and WebVTT can name a region: neither means anything to a player.
  const settings = rest.filter((word) => PLACE.test(word)).map((word) => ` ${word}`);
  return { start: start.text, end: end.text, settings: settings.join('') };
}
