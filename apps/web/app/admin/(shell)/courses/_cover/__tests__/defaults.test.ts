// @vitest-environment node
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const FOLDER = fileURLToPath(new URL('../photos/', import.meta.url));
const FILES = readdirSync(FOLDER).filter((file) => file !== 'README.md');
const SOURCE = readFileSync(fileURLToPath(new URL('../defaults.ts', import.meta.url)), 'utf8');
// A list page draws up to 24 of them, so each has to stay light.
const MOST_BYTES = 100_000;

describe('the default pictures of a course', () => {
  it('are eight', () => {
    expect(FILES).toHaveLength(8);
  });

  it.each(FILES)('%s is used, and light enough to draw many of', (file) => {
    expect(SOURCE).toContain(`'./photos/${file}'`);
    expect(statSync(`${FOLDER}${file}`).size).toBeLessThanOrEqual(MOST_BYTES);
  });

  it.each(FILES)('%s has a name that says only what is in it', (file) => {
    expect(file).toMatch(/^[a-z]+(-[a-z]+)*\.webp$/);
  });
});
