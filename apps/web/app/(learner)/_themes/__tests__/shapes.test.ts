import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const THEMES = join(__dirname, '..');
const stylesOf = (theme: 'paper' | 'studio'): string =>
  readdirSync(join(THEMES, theme), { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.css'))
    .map((file) => readFileSync(join(THEMES, theme, file), 'utf8'))
    .join('\n');

// The course player is shared: a theme that names none of these keeps round buttons and its lines.
describe('the corners and lines a theme gives the shared player', () => {
  it('has squarish buttons in Paper', () => {
    expect(stylesOf('paper')).toMatch(/--button-large: 12px;/);
  });

  it('names none in Room, so nothing changes there', () => {
    expect(stylesOf('studio')).not.toMatch(/--button-(small|medium|large)|--line-edge/);
  });
});
