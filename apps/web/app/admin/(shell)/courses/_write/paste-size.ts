import type { WordSize } from '@open-lms/contracts';

/** What a browser shows, in pixels. */
const NORMAL = 16;
const TO_PIXELS: Readonly<Record<string, number>> = {
  ...{ px: 1, pt: 4 / 3, pc: 16, in: 96, cm: 96 / 2.54, mm: 96 / 25.4, rem: NORMAL },
};
const NAMED: Readonly<Record<string, number>> = {
  ...{ 'xx-small': 9, 'x-small': 10, small: 13, medium: NORMAL, large: 18 },
  ...{ 'x-large': 24, 'xx-large': 32, 'xxx-large': 48 },
};
const STEPS: Readonly<Record<string, number>> = { smaller: 1 / 1.2, larger: 1.2 };
/** What `<font size>` stands for, from 1 to 7. */
const FONT = [10, 13, 16, 18, 24, 32, 48];
const LENGTH = /^(-?\d*\.?\d+)([a-z%]*)$/;

/** A length in pixels. `em` is what an `em` of it is. Null for what is no length. */
export function pixelsOf(said: string, em = NORMAL): number | null {
  const [, number, unit = ''] = LENGTH.exec(said.trim().toLowerCase()) ?? [];
  if (number === undefined) {
    return null;
  }
  if (unit === 'em' || unit === '%') {
    return Number(number) * (unit === '%' ? em / 100 : em);
  }
  const one = TO_PIXELS[unit];
  return one === undefined ? null : Number(number) * one;
}

const fontSize = (part: Element): number | null => {
  const said = part.tagName === 'FONT' ? part.getAttribute('size') : null;
  return said === null ? null : (FONT[Number(said) - 1] ?? null);
};

/** How large the words of a part are, in a part with words of `around`. */
export function sizeOf(part: HTMLElement, around: number): number {
  const said = part.style.fontSize;
  if (said) {
    const step = STEPS[said];
    return step ? around * step : (NAMED[said] ?? pixelsOf(said, around) ?? around);
  }
  const step = { SMALL: STEPS.smaller, BIG: STEPS.larger }[part.tagName];
  return step ? around * step : (fontSize(part) ?? around);
}

/** One of the steps of a page, beside the size most of the words have. Null: that size. */
export function stepOf(size: number, usual: number): WordSize | null {
  const times = size / usual;
  if (times <= 0.88) {
    return 'small';
  }
  if (times < 1.15) {
    return null;
  }
  return times < 1.5 ? 'large' : 'huge';
}
