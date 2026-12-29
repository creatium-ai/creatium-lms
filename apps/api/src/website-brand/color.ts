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
function fromOklab(l: number, a: number, b: number): string {
  const x = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const y = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const z = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const linear: Three = [
    4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z,
    -1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z,
    -0.0041960863 * x - 0.7034186147 * y + 1.707614701 * z,
  ];
  return fromLinear(linear);
}

function fromLinear(linear: Three): string {
  return hexOf(
    linear.map((part) => (part <= 0.0031308 ? 12.92 * part : 1.055 * part ** (1 / 2.4) - 0.055)),
  );
}

/** A number, or a share of `whole` written with a percent sign. */
const numberOf = (text: string, whole: number): number =>
  text.endsWith('%') ? Number.parseFloat(text) / 100 : Number.parseFloat(text) / whole;

/** CSS Lab uses a D50 white point. The matrix includes adaptation to sRGB's D65. */
function fromLab(l: number, a: number, b: number) {
  const f = (l + 16) / 116;
  const invert = (v: number) => (v > 6 / 29 ? v ** 3 : (116 * v - 16) / (24389 / 27));
  const x = 0.96422 * invert(f + a / 500);
  const y = invert(f);
  const z = 0.82521 * invert(f - b / 200);
  return fromLinear([
    3.1338561 * x - 1.6168667 * y - 0.4906146 * z,
    -0.9787684 * x + 1.9161415 * y + 0.033454 * z,
    0.0719453 * x - 0.2289914 * y + 1.4052427 * z,
  ]);
}

function fromP3(channels: Three) {
  const [r, g, b] = channels.map((value) =>
    value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
  );
  return fromLinear([
    1.22494 * r - 0.22494 * g,
    -0.042057 * r + 1.042057 * g,
    -0.019638 * r - 0.078636 * g + 1.098274 * b,
  ]);
}

function angle(text: string) {
  const n = Number.parseFloat(text);
  if (text.endsWith('turn')) {
    return n * 360;
  }
  if (text.endsWith('grad')) {
    return n * 0.9;
  }
  return text.endsWith('rad') ? (n * 180) / Math.PI : n;
}

function perceptual(space: string, [light, first, last]: string[]) {
  const ok = space.startsWith('ok');
  const scale = (text: string, range: number) =>
    text.endsWith('%') ? numberOf(text, 1) * range : Number(text);
  const l = clamp(numberOf(light, ok ? 1 : 100)) * (ok ? 1 : 100);
  const convert = ok ? fromOklab : fromLab;
  if (space.endsWith('lab')) {
    return convert(l, scale(first, ok ? 0.4 : 125), scale(last, ok ? 0.4 : 125));
  }
  const c = scale(first, ok ? 0.4 : 150);
  const h = (angle(last) * Math.PI) / 180;
  return convert(l, c * Math.cos(h), c * Math.sin(h));
}

const CALL = /^(rgba?|hsla?|(?:ok)?l(?:ab|ch)|color)\(([^()]{1,100})\)$/i;
const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)%?$/;
const ANGLE = /^[+-]?(?:\d+\.?\d*|\.\d+)(deg|turn|grad|rad)?$/;

/** Recognize channel-only variables without treating dimensions as colors. */
function channelsOf(text: string): string {
  if (text.includes('(')) {
    return text;
  }
  const parts = text.trim().split(/[\s,]+/);
  if (parts.length !== 3) {
    return text;
  }
  if (
    ANGLE.test(parts[0]) &&
    parts.slice(1).every((value) => value.endsWith('%') && NUMBER.test(value))
  ) {
    return 'hsl(' + text + ')';
  }
  return parts.every((value) => /^\d{1,3}$/.test(value) && Number(value) <= 255)
    ? 'rgb(' + text + ')'
    : text;
}

function validChannels(name: string, parts: string[]) {
  let hue = -1;
  if (name.startsWith('hsl')) {
    hue = 0;
  }
  if (name.endsWith('lch')) {
    hue = 2;
  }
  if (parts.length === 4) {
    const alpha = parts.pop();
    if (!alpha || !NUMBER.test(alpha) || numberOf(alpha, 1) < SOLID) {
      return false;
    }
  }
  return parts.length === 3 && parts.every((v, i) => (i === hue ? ANGLE : NUMBER).test(v));
}

function functionColor(name: string, body: string) {
  const parts = body.trim().split(/[\s,/]+/);
  const space = name === 'color' ? parts.shift() : undefined;
  if (!validChannels(name, parts)) {
    return;
  }
  if (name.startsWith('rgb')) {
    return hexOf(parts.map((part) => numberOf(part, 255)));
  }
  if (name.startsWith('hsl')) {
    return fromHsl(angle(parts[0]), clamp(numberOf(parts[1], 100)), clamp(numberOf(parts[2], 100)));
  }
  if (name !== 'color') {
    return perceptual(name, parts);
  }
  const channels = parts.map((value) => clamp(numberOf(value, 1))) as Three;
  if (space === 'srgb') {
    return hexOf(channels);
  }
  if (space === 'display-p3') {
    return fromP3(channels);
  }
  return undefined;
}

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
  const call = CALL.exec(channelsOf(text.toLowerCase()));
  const color = call && functionColor(call[1], call[2]);
  return color && HEX.test(color) ? color : undefined;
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
