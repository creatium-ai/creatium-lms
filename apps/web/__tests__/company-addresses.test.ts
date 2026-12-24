import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { CompanySlug, RESERVED_COMPANY_SLUGS } from '@open-lms/contracts';
import { expect, it } from 'vitest';

const web = join(import.meta.dirname, '..');

// Next leaves route groups and parallel slots out of the address.
function appPaths(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const { name } = entry;
    if (!entry.isDirectory() || name.startsWith('_') || name.startsWith('[')) {
      return [];
    }
    if (name.startsWith('@') || (name.startsWith('(') && name.endsWith(')'))) {
      return appPaths(join(folder, name));
    }
    return [name];
  });
}

function pagePaths(): string[] {
  return readdirSync(join(web, 'pages'), { withFileTypes: true })
    .map((entry) => (entry.isDirectory() ? entry.name : entry.name.replace(/\.[jt]sx?$/, '')))
    .filter((path) => path !== 'index' && !path.startsWith('_') && !path.startsWith('['));
}

it('keeps every top-level route and public file or folder out of company addresses', () => {
  const paths = [
    ...appPaths(join(web, 'app')),
    ...pagePaths(),
    ...readdirSync(join(web, 'public')),
  ];
  expect(paths.filter((path) => !RESERVED_COMPANY_SLUGS.has(path))).toEqual([]);
  expect(paths.filter((path) => CompanySlug.safeParse(path).success)).toEqual([]);
});
