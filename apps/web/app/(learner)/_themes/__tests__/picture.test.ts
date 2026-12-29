import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { paper } from '../paper';

// As Next gives it: an address with the content's hash in it, which a browser may keep for good.
vi.mock('../../../admin/_ui/maker-ground.webp', () => ({
  default: { src: '/media/ground.0a1b2c.webp' },
}));

it('names the picture by its hashed address', () => {
  expect(paper.picture).toBe('/media/ground.0a1b2c.webp');
});

// A preload of anything but the file in the style sheet would load it twice.
it('draws that same file, with its own color under it until it is there', () => {
  const css = readFileSync(join(__dirname, '../paper/shell.module.css'), 'utf8');
  const drawn = css.match(/url\([^)]*\)[^;]*;/g) ?? [];
  expect(drawn).toHaveLength(2);
  for (const layer of drawn) {
    expect(layer).toContain("url('../../../admin/_ui/maker-ground.webp')");
    expect(layer).toMatch(/,\s*var\(--paper\);$/);
  }
});

it('keeps the texture faint behind the learner page and its phone menu', () => {
  const css = readFileSync(join(__dirname, '../paper/shell.module.css'), 'utf8');
  expect(css).toContain('--veil: color-mix(in srgb, var(--paper) 90%, transparent)');
  const layers = [...css.matchAll(/background:([^;]*maker-ground[^;]*);/g)];
  expect(layers).toHaveLength(2);
  for (const [, value] of layers) {
    expect(value).toContain('linear-gradient(var(--veil), var(--veil))');
  }
});
