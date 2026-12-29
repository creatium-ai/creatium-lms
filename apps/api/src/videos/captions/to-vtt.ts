import { safeLine, showsText } from './cue-text.js';
import { ARROW, timingOf, type Timing } from './timing.js';

/**
 * The file is no captions file. `line` is where it stops being one, counted from 1. `isBackwards`:
 * it is one but for the times on that line, which do not end after they start.
 */
export class NotCaptions extends Error {
  constructor(
    readonly line?: number,
    readonly isBackwards = false,
  ) {
    super(line === undefined ? 'not a captions file' : `line ${line} is not as it should be`);
    this.name = 'NotCaptions';
  }
}

interface Line {
  text: string;
  /** Counted from 1, as an editor does. */
  number: number;
}

interface Cue extends Timing {
  line: number;
  lines: string[];
}

type Format = 'vtt' | 'srt';

const HEADER = /^WEBVTT(?:[ \t]|$)/;
/** Blocks of WebVTT without words: comments, and styles that only this file knows of. */
const ASIDE = /^(?:NOTE|STYLE|REGION)(?:[ \t]|$)/;
const LINE_BREAK = /\r\n|\r|\n/;

function textOf(bytes: Uint8Array): string {
  try {
    // It takes the mark some editors put at the start of a file away too.
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    if (!text.includes('\0')) {
      return text;
    }
  } catch {
    // Told below: the bytes are no UTF-8.
  }
  throw new NotCaptions();
}

/** Lines that stand together, with an empty line between them and the next. */
function blocksOf(lines: readonly Line[]): Line[][] {
  const blocks: Line[][] = [[]];
  for (const line of lines) {
    if (line.text.trim() !== '') {
      blocks[blocks.length - 1].push(line);
    } else if (blocks[blocks.length - 1].length > 0) {
      blocks.push([]);
    }
  }
  return blocks.filter((block) => block.length > 0);
}

const isTiming = ({ text }: Line): boolean => text.includes(ARROW);

/** The cue a block holds: a name or number if it has one, when it is shown, and its words. */
function cueOf(block: readonly Line[], timed: number): Cue {
  const timing = timingOf(block[timed].text);
  if (typeof timing === 'string') {
    throw new NotCaptions(block[timed].number, timing === 'backwards');
  }
  const words = block.slice(timed + 1);
  // Two cues with no empty line between them: nobody can tell where the second begins.
  const second = words.find(isTiming);
  if (second) {
    throw new NotCaptions(second.number);
  }
  return { ...timing, line: block[timed].number, lines: words.map(({ text }) => safeLine(text)) };
}

/** SubRip has no rule against an empty line inside a cue, and some files end with a lone number. */
function carryOn(cues: readonly Cue[], block: readonly Line[]): void {
  const isNumber = block.length === 1 && /^\s*\d+\s*$/.test(block[0].text);
  if (!isNumber) {
    const { lines } = cues[cues.length - 1];
    for (const { text } of block) {
      lines.push(safeLine(text));
    }
  }
}

function cuesOf(blocks: readonly Line[][], format: Format): Cue[] {
  const cues: Cue[] = [];
  for (const block of blocks) {
    const timed = block.findIndex(isTiming);
    if (timed === 0 || timed === 1) {
      cues.push(cueOf(block, timed));
    } else if (timed > 1 || (format === 'srt' && cues.length === 0)) {
      throw new NotCaptions(block[0].number);
    } else if (format === 'srt') {
      carryOn(cues, block);
    } else if (!ASIDE.test(block[0].text)) {
      throw new NotCaptions(block[0].number);
    }
  }
  return cues;
}

/** What follows `WEBVTT` up to the first empty line is about the file, and shown nowhere. */
function withoutHeader(lines: readonly Line[]): readonly Line[] {
  const end = lines.findIndex(({ text }) => text.trim() === '' || text.includes(ARROW));
  return end === -1 ? [] : lines.slice(end);
}

function written({ start, end, settings, lines }: Cue): string {
  return `${start} ${ARROW} ${end}${settings}\n${lines.filter(showsText).join('\n')}\n`;
}

/**
 * Reads a WebVTT or SubRip file and writes a WebVTT file of our own from its cues. Nothing of the
 * file is passed on as it came. Throws `NotCaptions` for anything that is not one of the two.
 */
export function captionsFrom(bytes: Uint8Array) {
  const lines = textOf(bytes)
    .split(LINE_BREAK)
    .map((text, index) => ({ text, number: index + 1 }));
  const isVtt = HEADER.test(lines[0].text);
  const blocks = blocksOf(isVtt ? withoutHeader(lines) : lines);
  const cues = cuesOf(blocks, isVtt ? 'vtt' : 'srt').filter((cue) => cue.lines.some(showsText));
  if (cues.length === 0) {
    throw new NotCaptions();
  }
  return {
    vtt: ['WEBVTT\n', ...cues.map(written)].join('\n'),
    firstLineStartingAtOrAfter: (startMs: number) =>
      cues.find((cue) => cue.startMs >= startMs)?.line,
  };
}

export function toVtt(bytes: Uint8Array): string {
  return captionsFrom(bytes).vtt;
}
