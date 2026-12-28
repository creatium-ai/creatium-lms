import { hexColour } from '../mail/colour.js';

type Three = [number, number, number];

const clamp = (value: number, most = 1) => Math.min(most, Math.max(0, value));

function hexOf(parts: number[]): string {
  const bytes = parts.map((part) => Math.round(clamp(part) * 255));
  return `#${bytes.map((byte) => byte.toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

function fromHsl(h: number, s: number, l: number): string {
  const reach = s * Math.min(l, 1 - l);
  const part = (n: number) => {
    const k = (n + (((h % 360) + 360) % 360) / 30) % 12;
    return l - reach * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return hexOf([part(0), part(8), part(4)]);
}

/** Style sheets that a tool writes often use this one. The numbers are those of the OKLab space. */
function fromOklch(l: number, chroma: number, hue: number): string {
  const a = chroma * Math.cos((hue * Math.PI) / 180);
  const b = chroma * Math.sin((hue * Math.PI) / 180);
  const x = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const y = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const z = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const linear: Three = [
    4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z,
    -1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z,
    -0.0041960863 * x - 0.7034186147 * y + 1.707614701 * z,
  ];
  return hexOf(
    linear.map((part) => (part <= 0.0031308 ? 12.92 * part : 1.055 * part ** (1 / 2.4) - 0.055)),
  );
}

/** A number, or a share of `whole` written with a percent sign. */
const numberOf = (text: string, whole: number): number =>
  text.endsWith('%') ? Number.parseFloat(text) / 100 : Number.parseFloat(text) / whole;

const READ: Record<string, (parts: string[]) => string> = {
  rgb: (parts) => hexOf(parts.slice(0, 3).map((part) => numberOf(part, 255))),
  hsl: ([h, s, l]) =>
    fromHsl(Number.parseFloat(h), clamp(numberOf(s, 100)), clamp(numberOf(l, 100))),
  oklch: ([l, c, h]) =>
    fromOklch(
      clamp(numberOf(l, 1)),
      c.endsWith('%') ? numberOf(c, 1) * 0.4 : Number.parseFloat(c),
      Number.parseFloat(h),
    ),
};
const CALL = /^(rgb|hsl|oklch)a?\(([^()]{1,100})\)$/i;
/** Three bare numbers, kept in a variable for `hsl(var(--primary))`. */
const BARE_HSL = /^[\d.]+(deg)?\s+[\d.]+%\s+[\d.]+%$/;
/** Under this what is behind it shows through, so it is no color of its own. */
const SOLID = 0.9;
const HEX = /^#[0-9A-F]{6}$/;

function fromHex(text: string): string | undefined {
  const size = text.length === 9 ? 2 : 1;
  if (text.length !== 9 && text.length !== 5) {
    return hexColour(text);
  }
  const alpha = Number.parseInt(text.slice(-size).repeat(3 - size), 16) / 255;
  return alpha >= SOLID ? hexColour(text.slice(0, -size)) : undefined;
}

/** A color of a style sheet as `#RRGGBB`. Nothing for one that lets through what is behind it. */
export function colorOf(value: string): string | undefined {
  const text = value.replace(/!important/i, '').trim();
  if (text.startsWith('#')) {
    return fromHex(text);
  }
  const call = CALL.exec(BARE_HSL.test(text) ? `hsl(${text})` : text);
  const parts = call?.[2].split(/[\s,/]+/).filter(Boolean) ?? [];
  const isSolid = parts.length === 3 || (parts.length === 4 && numberOf(parts[3], 1) >= SOLID);
  const color = call && isSolid ? READ[call[1].toLowerCase()](parts) : '';
  return HEX.test(color) ? color : undefined;
}

interface Hsl {
  h: number;
  s: number;
  l: number;
}

function hueOf([r, g, b]: Three, max: number, range: number): number {
  if (max === r) {
    return (60 * ((g - b) / range) + 360) % 360;
  }
  return max === g ? 60 * ((b - r) / range) + 120 : 60 * ((r - g) / range) + 240;
}

export function hslOf(hex: string): Hsl {
  const parts = [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255) as Three;
  const max = Math.max(...parts);
  const range = max - Math.min(...parts);
  const l = max - range / 2;
  return range === 0
    ? { h: 0, s: 0, l }
    : { h: hueOf(parts, max, range), s: range / (1 - Math.abs(2 * l - 1)), l };
}

/** White, black, the grays and what is nearly one of them say nothing about a company. */
export function isColorful(hex: string): boolean {
  const { s, l } = hslOf(hex);
  // Near black or white a trace of color has a high saturation, so how far it reaches counts too.
  const reach = s * (1 - Math.abs(2 * l - 1));
  return s >= 0.2 && reach >= 0.12 && l >= 0.08 && l <= 0.92;
}

/** How far apart two hues are, 180 at most. */
export function hueGap(one: string, other: string): number {
  const gap = Math.abs(hslOf(one).h - hslOf(other).h);
  return Math.min(gap, 360 - gap);
}
