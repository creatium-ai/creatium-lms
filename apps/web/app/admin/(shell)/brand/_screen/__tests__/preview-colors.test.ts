import type { BrandLook } from '@open-lms/contracts';
import { hexToRgb } from '@open-lms/maker-ui';
import { describe, expect, it } from 'vitest';
import { roomStyle } from '../../../../../(learner)/_themes/studio/room-style';
import { learnerStyle } from '../../../../../_brand/learner-colors';
import { STANDARD_LOOK } from '../../../../../_brand/palette';
import { recolorFor, type Matrix, type Zone } from '../preview-colors';

const COLORS = ['#7A1F2B', '#E0A63A', '#1447C8', '#F5E9C8', '#0A0A14', '#8A8F94'];
const ZONES: Zone[] = ['page', 'main', 'gold', 'glass'];
const [WHITE, GRAY, BLACK] = ['#FFFFFF', '#808080', '#000000'] as const;
/** The paper is not the same everywhere: a sketch shows through it. */
const PAPERS = ['#FDFAF4', '#FEFAF4', '#FEF9F3', '#FFFBF7'];
/** A warm card on it, and the edge of one. */
const [CARD, EDGE] = ['#FDF6E8', '#F6E8CD'] as const;
const [TEAL, LIGHT_TEAL, GOLD] = ['#10454B', '#1C6469', '#F3D084'] as const;
/** What nobody can tell from the color beside it. */
const NEAR = 5;

const lookIn = (mainColor: string): BrandLook => ({ ...STANDARD_LOOK, mainColor });

/** What a browser draws of a color with this matrix, over the picture itself. */
function drawn(hex: string, matrix: Matrix): number[] {
  const own = hexToRgb(hex).map((part) => part / 255);
  const [r = 0, g = 0, b = 0, seen = 0] = [0, 5, 10, 15].map((from) => {
    const sum = [...own, 1, 1].reduce((all, part, at) => all + part * (matrix[from + at] ?? 0), 0);
    return Math.min(1, Math.max(0, sum));
  });
  return [r, g, b].map((part, at) => Math.round((part * seen + (own[at] ?? 0) * (1 - seen)) * 255));
}

it.each(ZONES)('leave the sample pictures alone in the standard look: %s', (zone) => {
  expect(recolorFor(zone, STANDARD_LOOK)).toBeNull();
});

describe.each(COLORS)('the sample pictures in %s', (color) => {
  const look = lookIn(color);
  const style = learnerStyle(look);
  const own = (name: string) => hexToRgb(style[name] ?? '');

  it.each<{ zone: Zone; becomes: [string, string][]; stay: string[] }>([
    { zone: 'page', becomes: [[TEAL, '--teal']], stay: [WHITE, BLACK] },
    {
      zone: 'main',
      becomes: [
        [TEAL, '--teal'],
        [LIGHT_TEAL, '--teal-mid'],
        [GOLD, '--gold-on-teal'],
      ],
      stay: [WHITE],
    },
    {
      zone: 'gold',
      becomes: [
        [TEAL, '--teal'],
        [GOLD, '--gold-soft'],
      ],
      stay: [WHITE, GRAY, BLACK],
    },
  ])('have the colors of the learner pages: $zone', ({ zone, becomes, stay }) => {
    const matrix = recolorFor(zone, look) ?? [];
    for (const [from, name] of becomes) {
      expect(drawn(from, matrix)).toEqual([...own(name)]);
    }
    for (const kept of stay) {
      expect(drawn(kept, matrix)).toEqual([...hexToRgb(kept)]);
    }
  });

  it('have no warm paper left, as on the learner pages', () => {
    const matrix = recolorFor('page', look) ?? [];
    for (const paper of PAPERS) {
      expect(Math.min(...drawn(paper, matrix)), paper).toBeGreaterThanOrEqual(255 - 2);
    }
    for (const part of drawn(CARD, matrix)) {
      expect(part).toBeGreaterThanOrEqual(255 - NEAR);
    }
    expect(Math.max(...drawn(EDGE, matrix)), 'the edge of a card is seen').toBeLessThan(252);
    for (const part of drawn(GRAY, matrix)) {
      expect(Math.abs(part - 128), 'gray words stay gray').toBeLessThanOrEqual(NEAR);
    }
  });

  it('have the tint of the glass in the Room', () => {
    const tint = String(roomStyle(look)['--tint']).split(' ').map(Number);
    // The glass of the standard look is `10 8 7`. Its panel is four fifths of that.
    const wanted = [10, 8, 7].map((was, at) => Math.round(40 + ((tint[at] ?? 0) - was) * 0.8));
    expect(drawn('#282828', recolorFor('glass', look) ?? [])).toEqual(wanted);
  });
});
