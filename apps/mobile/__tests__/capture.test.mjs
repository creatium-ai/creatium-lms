import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after, before } from 'node:test';
import { URL } from 'node:url';
import { android } from './android.mjs';

const both = 'video,audio';
const ask = 'ask Allow learn.example.org to use your ';
let cwd;

// The real dialog is a window. This one says yes and prints the question.
const dialog = `class Builder {
    String message;
    Runnable yes;
    Builder(Activity owner) {}
    interface Click { void onClick(Object dialog, int which); }
    interface Cancel { void onCancel(Object dialog); }
    Builder setMessage(String text) { message = text; return this; }
    Builder setNegativeButton(String text, Click click) { return this; }
    Builder setOnCancelListener(Cancel cancel) { return this; }
    Builder setPositiveButton(String text, Click click) {
        yes = () -> click.onClick(null, 0);
        return this;
    }
    void show() { System.out.println("ask " + message); yes.run(); }
}`;

before(() => {
  cwd = mkdtempSync(join(tmpdir(), 'mobile-capture-'));
  const chrome = android()['RNCWebChromeClient.java'];
  const request = chrome.match(/public void onPermissionRequest\([^]*?\n {4}\}/)[0];
  const answer = chrome.match(/private String capturePage;[^]*?\n {4}\};/)[0];
  const methods = [dialog, request, answer]
    .join('\n')
    .replace('new android.app.AlertDialog.Builder(', 'new Builder(');
  const harness = readFileSync(new URL('capture.java', import.meta.url), 'utf8');
  writeFileSync(
    join(cwd, 'Capture.java'),
    harness.replace('// Capture methods', () => methods),
  );
  execFileSync('javac', ['Capture.java'], { cwd });
});

after(() => rmSync(cwd, { recursive: true, force: true }));

function run(...args) {
  const text = execFileSync('java', ['-cp', '.', 'Capture', ...args], { cwd, encoding: 'utf8' });
  return text.trim().split(/\r?\n/);
}

test('a camera allowed for the scanner is named before a page gets it with the microphone', () => {
  assert.deepEqual(run(both, 'CAMERA', '0'), [
    'android RECORD_AUDIO',
    ask + 'camera and microphone?',
    'grant video audio',
  ]);
});

test('a no to the microphone still asks before the camera turns on', () => {
  assert.deepEqual(run(both, 'CAMERA', '-1'), [
    'android RECORD_AUDIO',
    ask + 'camera?',
    'grant video',
  ]);
});

test('what Android just asked for is not asked again', () => {
  assert.deepEqual(run(both, 'none', '0,0'), ['android CAMERA RECORD_AUDIO', 'grant video audio']);
});

test('what was allowed before is asked for by name, without Android', () => {
  assert.deepEqual(run('video', 'CAMERA', ''), [ask + 'camera?', 'grant video']);
});

test('nothing turns on after a no, or when another page is open by then', () => {
  assert.equal(run('audio', 'none', '-1').at(-1), 'deny');
  const next = 'https://learn.example.org/learner/second';
  assert.deepEqual(run(both, 'CAMERA', '0', next), ['android RECORD_AUDIO', 'deny']);
});
