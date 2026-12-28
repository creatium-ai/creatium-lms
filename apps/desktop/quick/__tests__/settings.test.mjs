import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { DEFAULT, openShortcut } from '../shortcut.mjs';

test('shortcut recovery preserves damaged settings and keeps a disabled shortcut off', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'lms-shortcut-'));
  t.after(() => rmSync(dir, { recursive: true }));
  const file = join(dir, 'shortcut.json');
  assert.equal(openShortcut(file).data, DEFAULT);
  assert.deepEqual(readdirSync(dir), []);
  const originals = ['"CommandOr', '"Tab"', '{}', 'false'];
  for (const text of originals) {
    writeFileSync(file, text);
    const shortcut = openShortcut(file);
    assert.equal(shortcut.data, DEFAULT);
    shortcut.save(null);
    assert.equal(openShortcut(file).data, null);
  }
  const key = 'CommandOrControl+Alt+Z';
  openShortcut(file).save(key);
  assert.equal(openShortcut(file).data, key);
  const backups = readdirSync(dir).filter((name) => name !== 'shortcut.json');
  assert.deepEqual(
    backups.map((name) => readFileSync(join(dir, name), 'utf8')).sort(),
    originals.sort(),
  );
});

test('saving a shortcut leaves a newer settings file in place', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'lms-shortcut-'));
  t.after(() => rmSync(dir, { recursive: true }));
  const file = join(dir, 'shortcut.json');
  writeFileSync(file, JSON.stringify(DEFAULT));
  const shortcut = openShortcut(file);
  writeFileSync(file, 'null');
  assert.throws(() => shortcut.save('CommandOrControl+Alt+Z'));
  assert.equal(openShortcut(file).data, null);
  assert.deepEqual(readdirSync(dir), ['shortcut.json']);
});
