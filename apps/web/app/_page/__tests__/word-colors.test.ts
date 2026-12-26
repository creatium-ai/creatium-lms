import { useTheme, type Theme } from '@mui/material/styles';
import { contrastRatio, createMakerTheme, makerThemeOptions } from '@open-lms/maker-ui';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { MakerColors as Paper } from '../../(learner)/_themes/paper/maker-colors';
import { MakerColors as Room } from '../../(learner)/_themes/studio/maker-colors';
import { roomStyle } from '../../(learner)/_themes/studio/room-style';
import { learnerStyle } from '../../_brand/learner-colors';
import { NIGHT, ownGround, ownWords, PAPER } from '../../_brand/lesson-colors';
import { STANDARD_LOOK } from '../../_brand/palette';
import { recolor } from '../../_brand/recolor';
import { wordMarks } from '../word-colors';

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

function frameTheme(Frame: typeof Paper): Theme {
  let theme: Theme | undefined;
  function Probe() {
    theme = useTheme();
    return null;
  }
  renderToStaticMarkup(createElement(Frame, { children: createElement(Probe) }));
  if (!theme) {
    throw new Error('No frame theme');
  }
  return theme;
}

function colors(theme: Theme, vars: Record<string, string>) {
  const styles = wordMarks(theme) as Record<string, Record<string, string>>;
  const read = (value = '') =>
    value.replace(
      /var\((--[\w-]+), (#[\da-f]{6})\)/i,
      (_, key: string, fallback: string) => vars[key] ?? fallback,
    );
  const names = ['main', 'accent', 'gray'];
  for (const name of names) {
    expect(styles[`& [data-cell="${name}"]`]?.background).toEqual(
      styles[`& mark[data-highlight="${name}"]`]?.background,
    );
  }
  return {
    link: read(styles['& a']?.color),
    words: names.map((name) => read(styles[`& [data-color="${name}"]`]?.color)),
    grounds: names.map((name) => read(styles[`& mark[data-highlight="${name}"]`]?.background)),
  };
}

const blueGreen = { mainColor: '#0B3D91', accentColor: '#00A651' };

it('uses the same company colors in the editor and in the frame shared by Paper and Atlas', () => {
  const editor = createMakerTheme(...((recolor(makerThemeOptions(), blueGreen) ?? []) as object[]));
  const paper = frameTheme(Paper);
  expect(colors(paper, learnerStyle(blueGreen))).toEqual(colors(editor, {}));
  expect(colors(paper, {}).grounds[0]).toBe(ownGround('#10454B').light);
  const room = frameTheme(Room);
  expect(colors(room, roomStyle(blueGreen)).grounds[1]).not.toBe(colors(room, {}).grounds[1]);
});

describe('named highlights on pages and inside notes', () => {
  it.each([STANDARD_LOOK, blueGreen, { mainColor: '#10515A', accentColor: '#1A0033' }])(
    'keeps words readable with $mainColor and $accentColor',
    (look) => {
      for (const mode of ['light', 'dark'] as const) {
        const { words, link, grounds } =
          mode === 'light'
            ? colors(frameTheme(Paper), learnerStyle(look))
            : colors(frameTheme(Room), roomStyle(look));
        for (const ground of [...grounds, ...COLORS.map((color) => ownGround(color)[mode])]) {
          expect(ground).toMatch(/^#[0-9a-f]{6}$/i);
          for (const word of [link, ...words, ...COLORS.map((color) => ownWords(color)[mode])]) {
            expect(contrastRatio(word, ground)).toBeGreaterThanOrEqual(4.5);
          }
        }
      }
    },
  );
});
