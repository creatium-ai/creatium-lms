import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { URL } from 'node:url';
import { buildSettings, macSettings } from '../settings.mjs';

const args = ['--mac-release'];
const api = {
  APPLE_API_KEY: import.meta.filename,
  APPLE_API_KEY_ID: 'example',
  APPLE_API_ISSUER: 'example',
};
const hash = 'A'.repeat(40);
const identity = () => '  1) ' + hash + ' "Developer ID Application: Example (TEAM)"';
const release = (env = {}) => buildSettings(args, 'darwin', { ...api, ...env }, identity);

test('Windows and Mac default to the same unsigned Test product regardless of release branding', () => {
  for (const platform of ['win32', 'darwin']) {
    const settings = buildSettings([], platform, {
      DESKTOP_APP_NAME: 'Example LMS',
      DESKTOP_APP_ID: 'org.example.lms',
      CSC_IDENTITY_AUTO_DISCOVERY: 'false',
    });
    assert.deepEqual(settings, {
      name: 'Your LMS Test',
      id: 'org.openlms.yourlms.test',
      release: false,
      identity: null,
    });
    assert.deepEqual(macSettings(settings), {
      target: 'dmg',
      identity: null,
      notarize: false,
      hardenedRuntime: false,
    });
  }
});

test('Test builds reject even empty signing settings', () => {
  for (const key of [
    'CSC_LINK',
    'MAC_CSC_KEY_PASSWORD',
    'WIN_CSC_NAME',
    'CSC_KEYCHAIN',
    ...Object.keys(api),
  ]) {
    assert.throws(() => buildSettings([], 'win32', { [key]: '' }), /without signing settings/);
  }
});

test('release requires the exact flag and macOS', () => {
  for (const platform of ['win32', 'linux']) {
    assert.throws(() => buildSettings(args, platform, api, identity), /macOS/);
  }
  for (const flags of [['--release'], [...args, '--unsigned']]) {
    assert.throws(() => buildSettings(flags, 'darwin', api, identity), /macOS/);
  }
  assert.throws(() => buildSettings([], 'linux', {}), /Windows or macOS/);
});

test('release needs every API setting and a readable file, with no fallback credentials', () => {
  for (const key of Object.keys(api)) {
    for (const value of [undefined, '', ' ']) {
      assert.throws(() => release({ [key]: value }), new RegExp(key));
    }
  }
  for (const key of ['relative.p8', import.meta.dirname, import.meta.filename + '.missing']) {
    assert.throws(() => release({ APPLE_API_KEY: key }), /APPLE_API_KEY/);
  }
  for (const key of ['CSC_LINK', 'MAC_CSC_LINK', 'CSC_NAME', 'APPLE_ID']) {
    assert.throws(() => release({ [key]: 'other' }), /keychain identity/);
  }
});

test('only a valid Developer ID Application from the selected keychain qualifies', () => {
  for (const output of ['', identity().replace('Application', 'Installer'), 'Apple Development']) {
    assert.throws(
      () => buildSettings(args, 'darwin', api, () => output),
      /Developer ID Application/,
    );
  }
  const settings = buildSettings(
    args,
    'darwin',
    { ...api, CSC_KEYCHAIN: 'selected' },
    (keychain) => {
      assert.equal(keychain, 'selected');
      return identity();
    },
  );
  assert.equal(settings.identity, hash);
});

test('release has its own profile and ID and requires signed hardened images for both chips', () => {
  const settings = release();
  assert.equal(settings.name, 'Your LMS');
  assert.equal(settings.id, 'org.openlms.yourlms');
  const mac = macSettings(settings);
  assert.equal(mac.identity, hash);
  assert.equal(mac.forceCodeSigning, true);
  assert.equal(mac.hardenedRuntime, true);
  assert.equal(mac.notarize, true);
  assert.deepEqual(mac.target, [{ target: 'dmg', arch: ['arm64', 'x64'] }]);
  assert.equal(mac.entitlementsInherit, mac.entitlements);
  const plist = readFileSync(new URL('../../' + mac.entitlements, import.meta.url), 'utf8');
  assert.deepEqual(
    Array.from(plist.matchAll(/<key>([^<]+)<\/key>/g), (m) => m[1]),
    [
      'com.apple.security.cs.allow-jit',
      'com.apple.security.device.audio-input',
      'com.apple.security.device.camera',
    ],
  );
});

test('custom release settings reject unsafe file names, malformed IDs and Test collisions', () => {
  const custom = release({ DESKTOP_APP_NAME: 'Example LMS', DESKTOP_APP_ID: 'org.example.lms' });
  assert.equal(custom.name, 'Example LMS');
  assert.equal(custom.id, 'org.example.lms');
  for (const name of [
    '',
    '../App',
    'A\\B',
    'A  B',
    'A ',
    'A\n',
    'A$B',
    'A'.repeat(65),
    'YOUR LMS test',
  ]) {
    assert.throws(() => release({ DESKTOP_APP_NAME: name }), /DESKTOP_APP_NAME/);
  }
  for (const id of [
    '',
    'lms',
    'org..app',
    'org.1.app',
    'org.ex-.app',
    'org.ex/a.app',
    'org.openlms.yourlms.test',
  ]) {
    assert.throws(() => release({ DESKTOP_APP_ID: id }), /DESKTOP_APP_ID/);
  }
});
