import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const APP = join(__dirname, '..');
/** The files that hold what people read. */
const WORDS_FILE = /(copy|words)[^/]*\.tsx?$|\/_copy\/[^/]+\.tsx?$/;
const BRITISH =
  /\b(enrol|enrols|enrolments?|organisations?|colours?|cancelled|licences?|programmes?|behaviours?|favourites?|centres?|catalogues?)\b/i;

const files = readdirSync(APP, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => relative(APP, join(entry.parentPath, entry.name)).replaceAll('\\', '/'))
  .filter((name) => WORDS_FILE.test(name) && !name.includes('__tests__'));

/** The sentences in a file: a quoted text with a space in it. One without is a key or a code. */
const sentences = (code: string): string[] =>
  code
    .split('\n')
    .filter((line) => !/^\s*(\/\/|\/?\*|import )/.test(line))
    .flatMap((line) => [...line.matchAll(/(['"`])(.*?)\1/g)].map((match) => match[2] ?? ''))
    .map((text) => text.replace(/\$\{[^}]*\}/g, ''))
    .filter((text) => text.includes(' '));

describe('the words of the app', () => {
  it('finds the files with the words', () => {
    expect(files.length).toBeGreaterThan(40);
  });

  it('has US spelling everywhere', () => {
    const british = files.flatMap((name) =>
      sentences(readFileSync(join(APP, name), 'utf8'))
        .filter((text) => BRITISH.test(text))
        .map((text) => `${name}: ${text}`),
    );
    expect(british).toEqual([]);
  });
});
