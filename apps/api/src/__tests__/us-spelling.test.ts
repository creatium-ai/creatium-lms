import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(__dirname, '..');
const BRITISH =
  /\b(enrol|enrols|enrolments?|organisations?|colours?|cancelled|licences?|programmes?|behaviours?|favourites?|centres?|catalogues?)\b/i;

const files = readdirSync(SRC, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => relative(SRC, join(entry.parentPath, entry.name)).replaceAll('\\', '/'))
  .filter((name) => name.endsWith('.ts') && !name.includes('__tests__'));

/**
 * The sentences in a file: a quoted text with a space in it. One without is a key or a code. The
 * name of a log line stays as it is, because people search for it.
 */
const sentences = (code: string): string[] =>
  code
    .split('\n')
    .filter((line) => !/^\s*(\/\/|\/?\*|import )|\bmsg: /.test(line))
    .flatMap((line) => [...line.matchAll(/(['"`])(.*?)\1/g)].map((match) => match[2] ?? ''))
    .map((text) => text.replace(/\$\{[^}]*\}/g, ''))
    .filter((text) => text.includes(' '));

describe('the words the API answers with', () => {
  it('finds the files of the API', () => {
    expect(files.length).toBeGreaterThan(100);
  });

  it('has US spelling everywhere', () => {
    const british = files.flatMap((name) =>
      sentences(readFileSync(join(SRC, name), 'utf8'))
        .filter((text) => BRITISH.test(text))
        .map((text) => `${name}: ${text}`),
    );
    expect(british).toEqual([]);
  });
});
