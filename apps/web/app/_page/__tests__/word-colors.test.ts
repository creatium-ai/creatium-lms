import type { Theme } from '@mui/material/styles';
import { contrastRatio } from '@open-lms/maker-ui/colors';
import { describe, expect, it } from 'vitest';
import { NIGHT, ownGround, ownWords, PAPER, wordMarks } from '../word-colors';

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

describe('named highlights on pages and inside notes', () => {
  it.each([
    ['#FFFFFF', '#FFFFFF', '#D9A73E'],
    ['#1A1D1C', '#10515A', '#D9A73E'],
    ['#1A1D1C', '#10515A', '#1A0033'],
  ])('keeps links and all colors readable with %s, %s and %s', (primary, main, accent) => {
    const theme = {
      maker: { text: { primary }, scale: { teal: { 700: main }, gold: { 400: accent } } },
    } as unknown as Theme;
    const styles = wordMarks(theme) as Record<string, Record<string, string>>;
    const mode = primary === '#FFFFFF' ? 'dark' : 'light';
    const names = ['main', 'accent', 'gray'];
    const words = [
      styles['& a']?.color ?? '',
      ...names.map((name) => styles[`& [data-color="${name}"]`]?.color ?? ''),
      ...COLORS.map((color) => ownWords(color)[mode]),
    ];
    const grounds = [
      ...names.map((name) => styles[`& mark[data-highlight="${name}"]`]?.background ?? ''),
      ...COLORS.map((color) => ownGround(color)[mode]),
    ];
    for (const ground of grounds) {
      expect(ground).toMatch(/^#[0-9a-f]{6}$/i);
      for (const word of words) {
        expect(contrastRatio(word, ground)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});
