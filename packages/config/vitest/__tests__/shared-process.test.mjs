import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { sharedProcess } from '../shared-process.mjs';

let root;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'shared-process-'));
  mkdirSync(join(root, 'src/__tests__'), { recursive: true });
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

const write = (name, text) => writeFileSync(join(root, 'src/__tests__', name), text);

it('runs every file in one process when none replaces a module', () => {
  write('plain.test.ts', "vi.spyOn(store, 'get');");

  expect(sharedProcess(root)).toEqual({ isolate: false });
});

it.each([
  ['a.test.ts', "vi.mock('../a.js');"],
  ['a.test.ts', "vi.doMock('../a.js');"],
  ['a.test.ts', 'vi.resetModules();'],
  ['a.test.ts', "vitest.mock<typeof a>('../a.js');"],
  ['a.test.ts', "vi\n  .mock('../a.js');"],
  ['a.test.tsx', "vi.mock('../a.js');"],
  ['a.spec.ts', "vi.mock('../a.js');"],
])('keeps %s with %j out of the shared process, and still runs it', (name, text) => {
  write('plain.test.ts', '');
  write(name, text);

  const [shared, own] = sharedProcess(root).projects.map((project) => project.test);

  expect(shared.isolate).toBe(false);
  expect(shared.exclude).toContain(`src/__tests__/${name}`);
  expect(own.include).toEqual([`src/__tests__/${name}`]);
  expect(own.isolate).toBeUndefined();
});
