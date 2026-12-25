import { contrastRatio } from '@open-lms/maker-ui/colors';
import { describe, expect, it } from 'vitest';
import { NIGHT, ownGround, ownWords, PAPER } from '../word-colors';

const COLORS = ['#FFFF00', '#FFFFFF', '#000000', '#FF0000', '#0000FF', '#00FF00', '#7F7F7F'];

describe('a color of the author', () => {
  it.each(COLORS)('%s reads on every page, and on every highlight', (color) => {
    const words = ownWords(color);
    expect(contrastRatio(words.light, PAPER)).toBeGreaterThanOrEqual(6.5);
    expect(contrastRatio(words.dark, NIGHT)).toBeGreaterThanOrEqual(6.5);
    for (const other of COLORS) {
      const ground = ownGround(other);
      expect(contrastRatio(words.light, ground.light)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(words.dark, ground.dark)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
