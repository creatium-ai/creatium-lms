import { cleanSvgFile } from './clean-svg.js';
import { colorOf, isColorful } from './color.js';
import { elementsOf, treeOf } from './elements.js';

type Drawing = { svg: string } | { bytes: Uint8Array };
const PAINTS = new Set(['fill', 'stroke', 'stop-color']);

/** Only the cleaned shapes of a ranked logo. A repeated paint beats a single accent.
 * In a tie, prefer the first paint in the drawing. */
function strongest(svg: string) {
  const counts = new Map<string, number>();
  for (const element of elementsOf(treeOf(svg))) {
    for (const { name, value } of element.attrs) {
      if (!PAINTS.has(name)) {
        continue;
      }
      const color = colorOf(value);
      if (color && isColorful(color)) {
        counts.set(color, (counts.get(color) ?? 0) + 1);
      }
    }
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
}

export function logoColor(drawings: readonly Drawing[]): string | null {
  for (const drawing of drawings) {
    const svg =
      'svg' in drawing ? drawing.svg : cleanSvgFile(Buffer.from(drawing.bytes).toString('utf8'));
    const color = svg && strongest(svg);
    if (color) {
      return color;
    }
  }
  return null;
}
