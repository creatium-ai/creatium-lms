/** What stands between the round brackets of a link. */
export interface Target {
  address: string;
  hasTitle: boolean;
  /** Where the text goes on after the closing bracket. */
  end: number;
}

/** More than an address has. Without a limit, brackets that never close cost a lot. */
const MAX_BRACKETS = 8;
const IN_ANGLES = /<([^<>\n]*)>/y;
const ENDS = /([ \t]+(?:"[^"\n]*"|'[^'\n]*'))?[ \t]*\)/y;
const ESCAPED = /\\([!-/:-@[-`{-~])/g;

export function matchAt(pattern: RegExp, source: string, at: number): RegExpExecArray | null {
  pattern.lastIndex = at;
  return pattern.exec(source);
}

const isSpace = (sign: string): boolean => sign === ' ' || sign === '\t' || sign === '\n';

/** Where an address without angle brackets ends. Brackets within it come in pairs. */
function endOfAddress(source: string, from: number): number | undefined {
  let open = 0;
  let at = from;
  while (at < source.length && !isSpace(source[at])) {
    if (source[at] === '(') {
      open += 1;
    } else if (source[at] === ')') {
      open -= 1;
    }
    if (open < 0) {
      return at;
    }
    if (open > MAX_BRACKETS) {
      return undefined;
    }
    at += source[at] === '\\' ? 2 : 1;
  }
  return open === 0 ? Math.min(at, source.length) : undefined;
}

function addressFrom(source: string, from: number): { raw: string; end: number } | undefined {
  if (source[from] === '<') {
    const found = matchAt(IN_ANGLES, source, from);
    return found ? { raw: found[1], end: from + found[0].length } : undefined;
  }
  const end = endOfAddress(source, from);
  return end === undefined ? undefined : { raw: source.slice(from, end), end };
}

/** Reads on from the opening bracket. Undefined when what follows is not the end of a link. */
export function targetAt(source: string, bracket: number): Target | undefined {
  const [spaces] = matchAt(/[ \t]*/y, source, bracket + 1) as RegExpExecArray;
  const found = addressFrom(source, bracket + 1 + spaces.length);
  const ends = found && matchAt(ENDS, source, found.end);
  return ends
    ? {
        address: found.raw.replace(ESCAPED, '$1'),
        hasTitle: ends[1] !== undefined,
        end: found.end + ends[0].length,
      }
    : undefined;
}

/** Meant as a link, but its address has something in it that ends it too early. */
export const looksLikeAddress = (source: string, bracket: number): boolean =>
  matchAt(/\([ \t]*<?https?:/iy, source, bracket) !== null;
