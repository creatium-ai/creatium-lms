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

// The owner's rule: one picture on every page, with no glow, tint or gradient over it.
it('lays nothing over the picture', () => {
  const css = readFileSync(join(__dirname, '../paper/shell.module.css'), 'utf8');
  for (const [, value = ''] of css.matchAll(/background:([^;]*maker-ground[^;]*);/g)) {
    expect(value).not.toContain('gradient');
  }
});
