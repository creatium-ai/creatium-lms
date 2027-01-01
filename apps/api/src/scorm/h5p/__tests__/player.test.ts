import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { loadH5pPlayer } from '../player.js';

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'lms-h5p-'));
  await mkdir(join(root, 'styles'));
  await writeFile(join(root, 'main.bundle.js'), 'main');
  await writeFile(join(root, 'main.bundle.js.map'), '{}');
  await writeFile(join(root, 'styles', 'h5p.css'), 'styles');
});
afterEach(() => rm(root, { recursive: true, force: true }));

it('reads the files of the player, without the maps of its source', async () => {
  await writeFile(join(root, 'frame.bundle.js'), 'frame');
  const before = await loadH5pPlayer(root);
  expect([...(before?.files.keys() ?? [])]).toEqual([
    'frame.bundle.js',
    'main.bundle.js',
    'styles/h5p.css',
    'licenses/GPL-3.0.txt',
    'licenses/h5p-player.txt',
  ]);
  expect(before?.files.get('styles/h5p.css')?.contentType).toBe('text/css');
  expect(before?.results.source).toContain('cmi.core.lesson_status');
  await writeFile(join(root, 'frame.bundle.js'), 'another frame');
  expect((await loadH5pPlayer(root))?.folder).not.toBe(before?.folder);
});

it('is the installed package, with the license texts that go with it', async () => {
  const player = await loadH5pPlayer();
  const textOf = (name: string) => player?.files.get(name)?.body.toString('utf8') ?? '';
  expect(textOf('main.bundle.js')).toContain('H5PStandalone');
  expect(textOf('frame.bundle.js')).toContain('externalDispatcher');
  expect(textOf('licenses/GPL-3.0.txt')).toContain('Version 3, 29 June 2007');
  expect(textOf('licenses/h5p-player.txt')).toContain('h5p-standalone 3.8.2');
  expect(textOf('fonts/inter/LICENSE.txt')).toContain('SIL OPEN FONT LICENSE');
  expect(textOf('fonts/open-sans/OFL.txt')).toContain('SIL OPEN FONT LICENSE');
});

it('loads nothing for its look from another site', async () => {
  const player = await loadH5pPlayer();
  const styles = player?.files.get('styles/h5p.css')?.body.toString('utf8') ?? '';
  const loaded = [...styles.matchAll(/url\(['"]?([^'")?#]+)/gu)].map(([, address]) => address);
  expect(loaded.length).toBeGreaterThan(0);
  for (const address of loaded) {
    expect([address, player?.files.has(address.replace('../', ''))]).toEqual([address, true]);
  }
});

it('does not start with half a player', async () => {
  await expect(loadH5pPlayer(root)).rejects.toThrow('frame.bundle.js');
});
