import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { sampleProfile } from '../packaging/profile.mjs';
import { asar, checkArchive, stage } from '../packaging/files.mjs';

test('the app archive contains exactly the approved runtime files', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'lms-package-'));
  t.after(() => rm(folder, { recursive: true, force: true, maxRetries: 5 }));
  const source = join(folder, 'source');
  await stage(source, { version: '1.0.0' }, 'Sample');
  const pack = async (name) => {
    const archive = join(folder, name + '.asar');
    await asar.createPackage(source, archive);
    return archive;
  };
  const archive = await pack('app');
  checkArchive(archive);
  const contents = asar.listPackage(archive);
  assert.ok(!contents.some((name) => /__tests__|\.md$/.test(name)));
  assert.equal(contents.filter((name) => name.endsWith('.webp')).length, 9);
  const preload = join(source, 'desktop', 'today', 'today.cjs');
  await rm(preload);
  const incomplete = await pack('incomplete');
  assert.throws(() => checkArchive(incomplete), assert.AssertionError);
  await writeFile(preload, '');
  await writeFile(join(source, 'desktop', 'background', 'extra.js'), '');
  const extra = await pack('extra');
  assert.throws(() => checkArchive(extra), assert.AssertionError);
});

test('the release archive uses the selected product and excludes the Test launcher sample', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'lms-release-'));
  t.after(() => rm(folder, { recursive: true, force: true, maxRetries: 5 }));
  const source = join(folder, 'source');
  await stage(source, { version: '1.0.0' }, 'Example LMS', true);
  const archive = join(folder, 'app.asar');
  await asar.createPackage(source, archive);
  checkArchive(archive, true);
  const manifest = JSON.parse(asar.extractFile(archive, 'package.json').toString());
  assert.equal(manifest.productName, 'Example LMS');
  assert.equal(manifest.name, 'example-lms');
  assert.ok(!asar.listPackage(archive).some((file) => file.includes('sample.')));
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
