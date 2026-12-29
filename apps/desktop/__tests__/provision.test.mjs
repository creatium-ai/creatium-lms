import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import test from 'node:test';
import {
  downloadAddress,
  downloadName,
  setupAddress,
} from '../../../packages/contracts/desktop.mjs';
import { initialHome, windowsHome, macHome, confirmSetup, setupLink } from '../provision.mjs';

const home = 'https://learn.example:8443/acme/';
const link = (address) => 'yourlms://setup?site=' + encodeURIComponent(address);

function checked(value) {
  const token = 'lms1.' + Buffer.from(value).toString('base64url');
  return (
    'Acme-' + token + '.' + createHash('sha256').update(token).digest('hex').slice(0, 12) + '.exe'
  );
}

test('download names round trip the canonical home and tolerate browser copy suffixes', () => {
  for (const ext of /** @type {const} */ (['exe', 'dmg'])) {
    const name = downloadName('Acme & Co.', home, ext);
    assert.match(name, /^Acme-Co-lms1\./);
    for (const suffix of ['', ' (1)', '(12)', ' copy']) {
      assert.equal(downloadAddress(name.replace('.' + ext, suffix + '.' + ext), ext), home);
    }
  }
  assert.equal(
    downloadAddress(downloadName('Acme', 'https://LEARN.example:443', 'exe'), 'exe'),
    'https://learn.example/',
  );
  assert.equal(downloadName('Acme', home + 'a'.repeat(200), 'dmg'), null);
  // @ts-expect-error Test an unsupported extension from an untyped download request.
  assert.equal(downloadName('Acme', home, 'zip'), null);
});

test('the complete basename must match a known version, extension and check value', () => {
  const name = downloadName('Acme', home, 'exe');
  for (const value of [
    '../' + name,
    '..\\' + name,
    '/tmp/' + name,
    'a'.repeat(256) + name,
    name + '.exe',
    name + '.cmd',
    name + '\n',
    name.replace('lms1', 'lms2'),
    name.replace('lms1.', 'lms1.x'),
    name.replace('.exe', '0.exe'),
    name.replace('Acme', 'Acme\u202e'),
    name.replace('Acme', 'Acme:invalid'),
    null,
    checked('https://LEARN.example'),
    checked(Buffer.from([255, 128])),
  ]) {
    assert.equal(downloadAddress(value, 'exe'), null, value);
  }
  assert.equal(downloadAddress(name, 'dmg'), null);
});

test('even a valid checksum cannot admit credentials, path tricks, unsafe schemes or disguised hosts', () => {
  for (const bad of [
    'file:///tmp',
    'http://learn.example',
    'javascript:alert(1)',
    'yourlms://setup',
    'learn.example',
    'https://a:b@learn.example/',
    'https://learn.example@other.example/',
    home + '?x',
    home + '#x',
    home + '..',
    home + '%2e%2E',
    home + '%2Fetc',
    home + '%5C',
    home + '%252F',
    home + '\\other',
    home + '//other',
    'https://learn.example./',
    'https://leаrn.example/',
    'https://learn%2eexample/',
    'https://learn。example/',
    'http://localhost.example/',
    'http://127.1/',
    'https://localhost/',
    home + 'a'.repeat(2049),
  ]) {
    assert.equal(setupAddress(bad), null, bad);
    assert.equal(downloadAddress(checked(bad), 'exe'), null, bad);
    assert.equal(setupLink(link(bad)), null, bad);
  }
});

test('outside setup asks every time and shows the complete host, port and path literally', async () => {
  const address = setupLink(link(home));
  assert.equal(address, home);
  for (const bad of [
    link(home) + '&site=other',
    link(home) + '#x',
    link(home) + '&path=x',
    link(home).replace('setup', 'setup.evil'),
  ]) {
    assert.equal(setupLink(bad), null);
  }
  const visits = [];
  const target = 'https://learn.example.other.example:8443/acme';
  for (const response of [0, 1, 0]) {
    await confirmSetup(
      setupLink(link(target)),
      async (options) => {
        assert.equal(options.defaultId, 0);
        assert.equal(options.detail, 'learn.example.other.example:8443\n\n' + target);
        return { response };
      },
      (value) => visits.push(value),
    );
  }
  assert.deepEqual(visits, [target]);
});

test('Windows installs consume only their fixed handoff file, portable uses its own basename', () => {
  const exe = 'C:\\Apps\\LMS\\app.exe';
  const name = downloadName('Acme', home, 'exe');
  const take = (path) => {
    assert.equal(path, 'C:\\Apps\\LMS\\lms-install.txt');
    return name;
  };
  assert.equal(windowsHome(exe, undefined, take), home);
  assert.equal(windowsHome(exe, '../' + name, assert.fail), null);
  assert.equal(windowsHome(exe, 'C:\\Downloads\\' + name, assert.fail), home);
  assert.equal(
    windowsHome(exe, undefined, () => '..\\' + name),
    null,
  );
  assert.equal(
    windowsHome(exe, undefined, () => {
      throw new Error();
    }),
    null,
  );
});

test('a company shortcut leaves the installer handoff for the next ordinary launch', async () => {
  const options = { packaged: true, platform: 'win32', saved: true, build: home };
  let reads = 0;
  const windows = () => {
    reads++;
    return home;
  };
  for (const arg of ['--lms-id=one', '--LMS-ID=removed', '--lms-id=']) {
    assert.equal(
      await initialHome({ ...options, args: ['app.exe', arg] }, assert.fail, windows),
      null,
    );
  }
  assert.equal(reads, 0);
  assert.equal(await initialHome(options, assert.fail, windows), home);
  assert.equal(reads, 1);
});

test('only the running volume can supply the Mac disk image name', async () => {
  const image = (mount, file) =>
    '<dict><key>system-entities</key><array><dict><key>mount-point</key><string>/Volumes/' +
    mount +
    '</string></dict></array><key>image-path</key><string>/Users/Shared/' +
    file +
    '</string></dict>';
  const name = downloadName('Acme', home, 'dmg');
  const exe = '/Volumes/LMS/LMS.app/Contents/MacOS/LMS';
  const run = async (bin, args, options) => {
    assert.equal(bin, '/usr/bin/hdiutil');
    assert.deepEqual(args, ['info', '-plist']);
    assert.equal(options.timeout, 2000);
    return {
      stdout:
        '<plist><dict><key>images</key><array>' +
        image('LMS 2', downloadName('Acme', 'https://different.example', 'dmg')) +
        image('LMS', name) +
        '</array></dict></plist>',
    };
  };
  assert.equal(await macHome(exe, run), home);
  assert.equal(await macHome(exe.replace('LMS/', 'LMS2/'), run), null);
  assert.equal(await macHome('/Applications/LMS.app/Contents/MacOS/LMS', assert.fail), null);
  assert.equal(
    await macHome(exe, async () => {
      throw new Error('timeout');
    }),
    null,
  );
});

test('packaged launches ignore runtime overrides, keep saved Macs and still accept a second Windows install', async () => {
  const environment = 'http://localhost:3000/acme';
  const options = { packaged: true, platform: 'darwin', environment, saved: true };
  assert.equal(await initialHome(options, assert.fail), null);
  assert.equal(
    await initialHome({ ...options, saved: false, checkedDisk: true }, assert.fail),
    null,
  );
  assert.equal(await initialHome({ ...options, saved: false }, async () => null), null);
  assert.equal(await initialHome({ ...options, platform: 'win32' }, assert.fail, () => home), home);
  assert.equal(await initialHome({ ...options, packaged: false }), environment);
  assert.equal(
    await initialHome({ ...options, saved: false, build: environment }, async () => null),
    environment,
  );
  assert.equal(setupLink(link(environment)), null);
  assert.equal(setupLink(link(environment), true), environment);
});
