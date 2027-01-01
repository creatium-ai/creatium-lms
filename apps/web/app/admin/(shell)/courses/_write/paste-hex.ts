/** The colors people name most. A browser writes any other way to say a color as numbers. */
const NAMED: Readonly<Record<string, string>> = {
  ...{ black: '#000000', white: '#ffffff', gray: '#808080', grey: '#808080', silver: '#c0c0c0' },
  ...{ lightgray: '#d3d3d3', lightgrey: '#d3d3d3', darkgray: '#a9a9a9', darkgrey: '#a9a9a9' },
  ...{ red: '#ff0000', darkred: '#8b0000', crimson: '#dc143c', firebrick: '#b22222' },
  ...{ maroon: '#800000', tomato: '#ff6347', coral: '#ff7f50', salmon: '#fa8072' },
  ...{ orange: '#ffa500', darkorange: '#ff8c00', orangered: '#ff4500', gold: '#ffd700' },
  ...{ yellow: '#ffff00', khaki: '#f0e68c', brown: '#a52a2a', chocolate: '#d2691e' },
  ...{ green: '#008000', darkgreen: '#006400', forestgreen: '#228b22', seagreen: '#2e8b57' },
  ...{ lime: '#00ff00', limegreen: '#32cd32', olive: '#808000', lightgreen: '#90ee90' },
  ...{ blue: '#0000ff', darkblue: '#00008b', navy: '#000080', royalblue: '#4169e1' },
  ...{ steelblue: '#4682b4', dodgerblue: '#1e90ff', lightblue: '#add8e6', skyblue: '#87ceeb' },
  ...{ teal: '#008080', aqua: '#00ffff', cyan: '#00ffff', turquoise: '#40e0d0' },
  ...{ purple: '#800080', indigo: '#4b0082', violet: '#ee82ee', darkviolet: '#9400d3' },
  ...{ fuchsia: '#ff00ff', magenta: '#ff00ff', pink: '#ffc0cb', hotpink: '#ff69b4' },
};
const SHORT = /^#([\da-f])([\da-f])([\da-f])$/;
const LONG = /^#?([\da-f]{6})(?:[\da-f]{2})?$/;
const NUMBERS = /^rgba?\(([^)]+)\)$/;
const BETWEEN = /[\s,/]+/;

function ofNumbers(said: string): string | null {
  const parts = said.trim().split(BETWEEN).map(Number);
  // One that lets through what is under it is no color of its own.
  if (parts.length < 3 || parts.some(Number.isNaN) || parts[3] === 0) {
    return null;
  }
  const hex = parts.slice(0, 3).map((part) => Math.min(Math.max(Math.round(part), 0), 255));
  return `#${hex.map((part) => part.toString(16).padStart(2, '0')).join('')}`;
}

/** A color of another program as `#rrggbb`. Null for none, and for one that is not known here. */
export function hexOf(color: string): string | null {
  const said = color.trim().toLowerCase();
  const short = SHORT.exec(said);
  if (short) {
    return `#${short
      .slice(1)
      .map((part) => part + part)
      .join('')}`;
  }
  const long = LONG.exec(said)?.[1];
  if (long) {
    return `#${long}`;
  }
  const numbers = NUMBERS.exec(said)?.[1];
  return numbers ? ofNumbers(numbers) : (NAMED[said] ?? null);
}

/** Its darkest and its lightest part: how far they are apart is how much of a color it is. */
export function rangeOf(hex: string): { least: number; most: number } {
  const parts = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
  return { least: Math.min(...parts), most: Math.max(...parts) };
}
