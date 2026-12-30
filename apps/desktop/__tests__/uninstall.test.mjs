import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import test from 'node:test';

const packaging = join(import.meta.dirname, '..', 'packaging');
const cleanup = 'remove-shortcuts.ps1';

test('uninstall delegates shortcut checks without deleting by suffix', () => {
  const script = readFileSync(join(packaging, 'uninstall.nsh'), 'utf8');
  assert.doesNotMatch(script, /Delete\s+.*\.lnk/i);
  assert.match(
    script,
    /nsExec::Exec .*powershell\.exe.*remove-shortcuts\.ps1.*\$INSTDIR.*\$DESKTOP.*\$SMPROGRAMS/,
  );
});

test('the installer asks nothing and opens the app, and uninstall still asks about saved data', () => {
  const build = readFileSync(join(packaging, 'build.mjs'), 'utf8');
  assert.match(build, /oneClick: true/);
  assert.match(build, /runAfterFinish: true/);
  // A one-click uninstaller is always silent by then: checking that would never ask.
  const script = readFileSync(join(packaging, 'uninstall.nsh'), 'utf8');
  assert.doesNotMatch(script, /\$\{Silent\}/);
  assert.match(script, /GetOptions\} \$R0 "\/S"[\s\S]*Also remove sign-in data/);
});

test(
  'uninstall removes only verified company shortcuts',
  { skip: process.platform !== 'win32' },
  (t) => {
    const root = mkdtempSync(join(tmpdir(), 'lms links-'));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const folders = ['desktop', 'programs'].map((name) => join(root, name));
    const suffix = ' (Your LMS Test).lnk';
    const shell = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'RemoteSigned'];
    for (const cwd of folders) {
      mkdirSync(cwd);
      writeFileSync(join(cwd, 'Broken' + suffix), 'invalid');
      execFileSync(
        'powershell.exe',
        [
          ...shell,
          '-Command',
          `
      $ErrorActionPreference = 'Stop'
      $shell = New-Object -ComObject WScript.Shell
      function New-TestLink($name, $target, $arguments) {
        $link = $shell.CreateShortcut((Join-Path $PWD $name))
        $link.TargetPath = Join-Path (Split-Path $PWD.Path) $target
        $link.Arguments = $arguments
        $link.Save()
      }
      New-TestLink 'Owned${suffix}' 'App.exe' '--lms-id=first'
      New-TestLink 'Foreign${suffix}' 'Other.exe' '--lms-id=first'
      New-TestLink 'Personal${suffix}' 'App.exe' '--background'
      New-TestLink 'Custom.lnk' 'App.exe' '--lms-id=first'
    `,
        ],
        { cwd },
      );
    }
    execFileSync('powershell.exe', [
      ...shell,
      '-File',
      join(packaging, cleanup),
      join(root, 'app.exe'),
      ...folders,
    ]);
    for (const folder of folders) {
      assert.deepEqual(readdirSync(folder).sort(), [
        'Broken' + suffix,
        'Custom.lnk',
        'Foreign' + suffix,
        'Personal' + suffix,
      ]);
    }
  },
);
