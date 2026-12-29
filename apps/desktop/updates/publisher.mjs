import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rename, rm, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const powershell = String.raw`$ErrorActionPreference='Stop'
$signature = Get-AuthenticodeSignature -LiteralPath $env:LMS_SETUP
if ($signature.Status -ne 'Valid' -or $signature.SignatureType -ne 'Authenticode') { exit 1 }
$hash = [System.Security.Cryptography.SHA256]::Create().ComputeHash($signature.SignerCertificate.RawData)
if ([BitConverter]::ToString($hash).Replace("-","") -ne $env:LMS_PUBLISHER) { exit 1 }
$version = (Get-Item -LiteralPath $env:LMS_SETUP).VersionInfo.ProductVersion
if ($version -ne $env:LMS_VERSION) { exit 1 }`;

async function windowsPublisher(path, file, publisher) {
  if (!/^[A-F0-9]{64}$/.test(publisher)) {
    throw new Error('Missing certificate pin');
  }
  const executable = join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe');
  await run(executable, ['-NoProfile', '-NonInteractive', '-Command', powershell], {
    windowsHide: true,
    timeout: 60000,
    env: { ...process.env, LMS_SETUP: path, LMS_VERSION: file.version, LMS_PUBLISHER: publisher },
  });
}

async function launchInstaller(path) {
  const child = spawn(path, ['/S', '--updated', '--force-run'], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  await once(child, 'spawn');
  child.unref();
}

const appName = 'Your LMS.app';
async function verifyBundle(path, version, team) {
  const rule =
    'anchor apple generic and identifier "org.openlms.yourlms" and certificate leaf[subject.OU] = "' +
    team +
    '"';
  await run('/usr/bin/codesign', ['--verify', '--deep', '--strict', '-R=' + rule, path]);
  await run('/usr/sbin/spctl', ['--assess', '--type', 'execute', path]);
  const { stdout } = await run('/usr/bin/plutil', [
    '-extract',
    'CFBundleShortVersionString',
    'raw',
    join(path, 'Contents/Info.plist'),
  ]);
  if (stdout.trim() !== version) {
    throw new Error('Unexpected bundle version');
  }
}

async function replaceApp(source, version, team) {
  const destination = resolve(dirname(process.execPath), '../../..', appName);
  if (!process.execPath.startsWith(join(destination, 'Contents', 'MacOS') + '/')) {
    throw new Error('Unexpected application location');
  }
  const stage = await mkdtemp(join(dirname(destination), '.lms-'));
  const next = join(stage, appName);
  const previous = join(stage, 'previous.app');
  await run('/usr/bin/ditto', [source, next]);
  await verifyBundle(next, version, team);
  await rename(destination, previous);
  try {
    await rename(next, destination);
  } catch (error) {
    await rename(previous, destination);
    throw error;
  }
  // Never clean the backup until the new bundle is in place.
  await rm(stage, { recursive: true, force: true }).catch(() => {});
}

async function macPublisher(path, file, team, apply) {
  if (!/^[A-Z0-9]{10}$/.test(team)) {
    throw new Error('Missing team ID');
  }
  await run('/usr/bin/codesign', [
    '--verify',
    '--strict',
    '-R=anchor apple generic and certificate leaf[subject.OU] = "' + team + '"',
    path,
  ]);
  await run('/usr/sbin/spctl', [
    '--assess',
    '--type',
    'open',
    '--context',
    'context:primary-signature',
    path,
  ]);
  const mount = await mkdtemp(join(tmpdir(), 'lms-image-'));
  try {
    await run('/usr/bin/hdiutil', ['attach', '-readonly', '-nobrowse', '-mountpoint', mount, path]);
    const source = join(mount, appName);
    await verifyBundle(source, file.version, team);
    if (apply) {
      await replaceApp(source, file.version, team);
    }
  } finally {
    await run('/usr/bin/hdiutil', ['detach', mount]).catch(() => {});
    await rmdir(mount).catch(() => {});
  }
}

export async function verifyInstallation(config, version) {
  if (config.platform === 'windows') {
    if (basename(process.execPath) !== 'Your LMS.exe') {
      throw new Error('Unexpected app');
    }
    await windowsPublisher(process.execPath, { version }, config.certificate);
  } else {
    if (!/^[A-Z0-9]{10}$/.test(config.team)) {
      throw new Error('Missing team ID');
    }
    const bundle = resolve(dirname(process.execPath), '../..');
    if (basename(bundle) !== appName) {
      throw new Error('Unexpected app');
    }
    await verifyBundle(bundle, version, config.team);
  }
}

export function nativeInstaller(app, config) {
  const windows = config.platform === 'windows';
  const checkPublisher = (path, file) =>
    windows
      ? windowsPublisher(path, file, config.certificate)
      : macPublisher(path, file, config.team, false);

  async function install(path, file) {
    if (windows) {
      await launchInstaller(path);
    } else {
      await macPublisher(path, file, config.team, true);
      app.relaunch();
    }
    app.quit();
  }
  return { checkPublisher, install };
}
