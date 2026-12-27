import { globSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { configDefaults } from 'vitest/config';

const REPLACES_A_MODULE = /\b(vi|vitest)\s*\.\s*(mock|doMock|unmock|doUnmock|resetModules)\b/;

/**
 * Test options that run a package's files one after another in one process, so that what they all
 * import, and the in-process Postgres, is loaded once and not once per file.
 *
 * A file that replaces a module cannot share: it would find the real one already loaded, or leave
 * its own behind for the next file. Those files are found by reading them, and each still gets a
 * process to itself. Everything else a file changes (environment, clock, spies), it has to put back.
 */
export function sharedProcess(root) {
  const { include, exclude } = configDefaults;
  const replacing = globSync(include, { cwd: root, exclude })
    .filter((file) => REPLACES_A_MODULE.test(readFileSync(join(root, file), 'utf8')))
    // Vitest reads these as patterns, where Windows' backslash does not part folders.
    .map((file) => file.split(sep).join('/'));
  if (replacing.length === 0) {
    return { isolate: false };
  }
  return {
    projects: [
      {
        extends: true,
        test: {
          name: 'shared',
          isolate: false,
          exclude: [...configDefaults.exclude, ...replacing],
        },
      },
      { extends: true, test: { name: 'own', include: replacing } },
    ],
  };
}
