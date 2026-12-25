import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const APP = join(__dirname, '../..');
const AREAS = [
  'admin/(shell)',
  'admin/_ui',
  'admin/_look',
  'admin/_brand',
  'admin/_entry',
  'admin/setup',
  'start',
  '(learner)/_course',
  '(learner)/_themes/atlas',
  '(learner)/_themes/paper',
];

const stylesIn = (area: string): string[] =>
  readdirSync(join(APP, area), { recursive: true, encoding: 'utf8' }).filter(
    (file) => /\.(ts|tsx|css)$/.test(file) && !/__tests__/.test(file),
  );

/** A size in pixels under 13, as `fontSize: 12` or `font-size: 12px`. */
const SMALL = /(?:fontSize|font-size): *'?(?:[1-9]|1[0-2])(?:\.\d+)?(?:px|[,;' }])/g;

/** The smallest a size can get where it follows the window: `clamp(11.5px, 3.6vw, 13px)`. */
const SMALL_CLAMP = /(?:fontSize|font-size): *'?clamp\((?:[1-9]|1[0-2])(?:\.\d+)?px/g;
/** A few words share the width of a phone here, and only fit one of 320px in a smaller size. */
const SHRINKS = [
  'admin/_look/shell.ts',
  '(learner)/_themes/atlas/board.module.css',
  '(learner)/_themes/paper/shell.module.css',
];

describe('the words of the web app', () => {
  it.each(AREAS)('are nowhere under 13px in %s', (area) => {
    const files = stylesIn(area);
    expect(files.length).toBeGreaterThan(0);
    const found = files.flatMap((file) =>
      [...readFileSync(join(APP, area, file), 'utf8').matchAll(SMALL)].map(
        ([size]) => `${file}: ${size}`,
      ),
    );
    expect(found).toEqual([]);
  });

  it('shrink under 13px in the menus of a phone and the numbers of the learner home only', () => {
    const found = AREAS.flatMap((area) =>
      stylesIn(area)
        .map((file) => join(area, file).replaceAll('\\', '/'))
        .filter((file) => readFileSync(join(APP, file), 'utf8').match(SMALL_CLAMP)),
    );
    expect(found.sort()).toEqual([...SHRINKS].sort());
  });
});
