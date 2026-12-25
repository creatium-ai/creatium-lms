import { hexToRgb, parseHex } from '../../pickers/ColorPicker/colorModel';
import type { ColouredSeries } from '../ChartFrame/ChartFrame.types';

/** How far apart two colours are on the red, green and blue scales before they look apart. */
const APART = 80;

/** Dashes of a line that looks like one before it, like two, and so on. */
const DASHES = ['6 4', '2 3'] as const;

function lookAlike(a: string, b: string): boolean {
  if (parseHex(a) === null || parseHex(b) === null) {
    return a === b;
  }
  const other = hexToRgb(b);
  return Math.hypot(...hexToRgb(a).map((channel, i) => channel - other[i]!)) < APART;
}

/**
 * Dashes a line whose colour looks like that of a line before it. A brand may have one colour for
 * everything, and then its colours alone do not tell the lines apart.
 */
export function dashAlike(series: readonly ColouredSeries[]): ColouredSeries[] {
  return series.map((s, i) => {
    const alike = series.slice(0, i).filter(({ color }) => lookAlike(color, s.color)).length;
    return alike === 0 ? s : { ...s, dash: DASHES[(alike - 1) % DASHES.length] };
  });
}
