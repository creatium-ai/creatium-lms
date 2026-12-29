import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { sampleProfile } from '../packaging/profile.mjs';
import { checkArchive, stage } from '../packaging/files.mjs';

test('the app archive contains exactly the approved runtime files', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'lms-package-'));
  t.after(() => rm(folder, { recursive: true, force: true, maxRetries: 5 }));
  const source = join(folder, 'source');
  await stage(source, { version: '1.0.0' }, 'Sample');
  const { asar } = await import('../packaging/asar.mjs');
  const pack = async (name) => {
    const archive = join(folder, name + '.asar');
    await asar.createPackage(source, archive);
    return archive;
  };
  const archive = await pack('app');
  checkArchive(archive, asar);
  const contents = asar.listPackage(archive);
  assert.ok(!contents.some((name) => /__tests__|\.md$/.test(name)));
  assert.equal(contents.filter((name) => name.endsWith('.webp')).length, 9);
  const preload = join(source, 'apps', 'desktop', 'today', 'today.cjs');
  await rm(preload);
  const incomplete = await pack('incomplete');
  assert.throws(() => checkArchive(incomplete, asar), assert.AssertionError);
  await writeFile(preload, '');
  await writeFile(join(source, 'apps', 'desktop', 'background', 'extra.js'), '');
  const extra = await pack('extra');
  assert.throws(() => checkArchive(extra, asar), assert.AssertionError);
});

test('the sample keeps app and session data in a fresh temporary profile until quit', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'lms-profile-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const saved = join(folder, 'background.json');
  await writeFile(saved, 'original');
  const paths = { temp: folder, userData: folder, sessionData: folder };
  const app = Object.assign(new EventEmitter(), {
    getPath: (name) => paths[name],
    setPath: (name, value) => {
      paths[name] = value;
    },
  });
  sampleProfile(app);
  assert.notEqual(paths.userData, folder);
  assert.equal(paths.sessionData, paths.userData);
  assert.deepEqual(await readdir(paths.userData), []);
  await writeFile(join(paths.userData, 'background.json'), 'sample');
  assert.equal(await readFile(saved, 'utf8'), 'original');
  app.emit('quit');
  assert.deepEqual(await readdir(folder), ['background.json']);
});

test('the staged app includes the shared codec and the button-free waiting page', async (t) => {
  const source = await mkdtemp(join(tmpdir(), 'lms-staged-'));
  t.after(() => rm(source, { recursive: true, force: true, maxRetries: 5 }));
  await stage(source, { version: '1.0.0' }, 'Sample');
  const manifest = JSON.parse(await readFile(join(source, 'package.json'), 'utf8'));
  assert.equal(manifest.main, 'apps/desktop/packaging/entry.mjs');
  const desktop = join(source, 'apps', 'desktop');
  await import(pathToFileURL(join(desktop, 'background', 'reader.mjs')).href);
  const html = await readFile(join(desktop, 'waiting.html'), 'utf8');
  assert.doesNotMatch(html, /<button|<input/);
  const { downloadName } = await import(
    pathToFileURL(join(source, 'packages/contracts/desktop.mjs')).href
  );
  const { windowsHome } = await import(pathToFileURL(join(desktop, 'provision.mjs')).href);
  const home = 'https://learn.example/acme';
  assert.equal(windowsHome('app.exe', downloadName('Acme', home, 'exe')), home);
});
