import { ThemeProvider } from '@mui/material/styles';
import { contrastRatio, createMakerTheme, makerThemeOptions } from '@open-lms/maker-ui';
import { fireEvent, render, screen } from '@testing-library/react';
import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { Track } from '../../admin/(shell)/analytics/_screen/styles';
import { Words } from '../../admin/(shell)/courses/_write/words-styles';
import { CourseMenu } from '../../admin/(shell)/courses/_course/CourseMenu';
import { Facts, RemoveButton } from '../../admin/(shell)/courses/_learners/dialog-styles';
import { Word } from '../../admin/(shell)/courses/_learners/styles';
import { Word as PersonWord } from '../../admin/(shell)/people/_list/row-styles';
import { QuietButton } from '../../admin/(shell)/people/_person/styles';
import { ADMIN_LOOK } from '../../admin/_look';
import { learnerStyle } from '../learner-colors';
import { STANDARD_LOOK } from '../palette';
import { recolor } from '../recolor';
import { WARNING } from '../warning';

const GOLD = STANDARD_LOOK.accentColor;
const APP = join(__dirname, '../..');
const COMPANIES = ['#1E7B34', '#F2C200', '#B3261E', '#1F4FD8', '#1A1B1E'].map((mainColor) => ({
  mainColor,
  accentColor: GOLD,
}));

function themeOf(look: typeof STANDARD_LOOK) {
  const options = makerThemeOptions(ADMIN_LOOK);
  const painted = recolor(options, look);
  return painted ? createMakerTheme(...(painted as object[])) : createMakerTheme(options);
}

/** The color of what is drawn as `x`, in the admin of a company. */
function drawn(look: typeof STANDARD_LOOK, what: ReactNode, name: 'color' | 'backgroundColor') {
  const { unmount } = render(<ThemeProvider theme={themeOf(look)}>{what}</ThemeProvider>);
  const found = getComputedStyle(screen.getByTestId('x'))[name];
  unmount();
  return found;
}

const BAD: [string, ReactNode, 'color' | 'backgroundColor'][] = [
  ['a learner in the list', <Word data-testid="x" data-tone="bad" key="0" />, 'color'],
  [
    'a fact of a learner',
    <Facts key="1">
      <dd data-testid="x" data-tone="bad" />
    </Facts>,
    'color',
  ],
  ['a person in the list', <PersonWord data-testid="x" data-tone="bad" key="2" />, 'color'],
  [
    'a low bar',
    <Track key="3">
      <span data-testid="x" data-low="true" />
    </Track>,
    'backgroundColor',
  ],
  ['removing a learner', <RemoveButton data-testid="x" key="4" />, 'color'],
  ['a change that is seldom made', <QuietButton data-testid="x" key="6" />, 'color'],
];

it('keeps the current search match readable on blue', () => {
  const look = { mainColor: '#10515A', accentColor: '#0000FF' };
  const match = (
    <Words>
      <div className="ProseMirror">
        <span className="is-now" data-testid="x" />
      </div>
    </Words>
  );
  const color = (name: 'color' | 'backgroundColor') =>
    '#' +
    drawn(look, match, name)
      .match(/\d+/g)!
      .map((n) => Number(n).toString(16).padStart(2, '0'))
      .join('');
  expect(contrastRatio(color('color'), color('backgroundColor'))).toBeGreaterThanOrEqual(4.5);
});

describe('what asks for attention', () => {
  it('keeps the danger color on Delete course in every company', () => {
    const color = (look: typeof STANDARD_LOOK) => {
      const { unmount } = render(
        <ThemeProvider theme={themeOf(look)}>
          <CourseMenu
            title="Safety"
            manage
            busy={false}
            onCopy={() => undefined}
            onDelete={() => undefined}
          />
        </ThemeProvider>,
      );
      fireEvent.click(screen.getByRole('button', { name: 'More: Safety' }));
      const item = screen.getByRole('menuitem', { name: 'Delete course' });
      expect(item.getAttribute('data-danger')).toBe('true');
      const found = getComputedStyle(item).color;
      unmount();
      return found;
    };
    const ours = color(STANDARD_LOOK);
    expect(ours).toMatch(/^rgb/);
    for (const look of COMPANIES) {
      expect(color(look), look.mainColor).toBe(ours);
    }
  });

  it.each(BAD)('has the same color in every company: %s', (_name, what, name) => {
    const ours = drawn(STANDARD_LOOK, what, name);
    expect(ours).toMatch(/^rgb/);
    for (const look of COMPANIES) {
      expect(drawn(look, what, name), look.mainColor).toBe(ours);
    }
  });

  it.each([STANDARD_LOOK, ...COMPANIES])('can be read with $mainColor', (look) => {
    const { surface, text } = themeOf(look).maker;
    for (const words of [WARNING.words, WARNING.strong]) {
      expect(contrastRatio(words, surface.page)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(words, surface.card)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(text.onAction, words)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('is never set by the look of a company on the learner pages', () => {
    const frame = readFileSync(join(APP, '(learner)/_themes/paper/shell.module.css'), 'utf8');
    const at = (name: string) => new RegExp(`--${name}: (#\\w+);`).exec(frame)?.[1] ?? '';
    expect(contrastRatio(at('on-warning'), at('warning-soft'))).toBeGreaterThanOrEqual(4.5);
    for (const look of COMPANIES) {
      const style = learnerStyle(look);
      expect(Object.keys(style).filter((name) => name.includes('warning'))).toEqual([]);
      for (const ground of [style['--paper'], style['--surface'], style['--hover']]) {
        expect(contrastRatio(at('warning-ink'), ground ?? '')).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('takes no color of a company in any style of a bad state', () => {
    const BAD_STATE =
      /(?:data-(?:tone|state)=["'](?:bad|late|failed|overdue)["']|data-(?:low|late)\b)[^{]*\{[^}]*\}/g;
    const files = globSync('**/*.{css,ts,tsx}', { cwd: APP }).filter(
      (file) => !file.includes('__tests__'),
    );
    const rules = files.flatMap(
      (file) => readFileSync(join(APP, file), 'utf8').match(BAD_STATE) ?? [],
    );
    expect(rules.length).toBeGreaterThanOrEqual(6);
    for (const rule of rules) {
      expect(rule).not.toMatch(/gold|teal|--number/);
    }
  });
});
