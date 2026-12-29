import assert from 'node:assert/strict';
import process from 'node:process';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { URL } from 'node:url';

test('default identity, offline updates policy, and permission descriptions', async () => {
  delete process.env.APP_NAME;
  delete process.env.APP_ID;
  delete process.env.APP_ICON;
  const { default: app } = await import('../app.config.ts');
  assert.equal(app.name, 'Your LMS');
  assert.equal(app.ios.bundleIdentifier, 'org.openlms.yourlms');
  assert.equal(app.android.package, app.ios.bundleIdentifier);
  assert.equal(app.scheme, 'yourlms');
  assert.equal(app.updates.enabled, false);
  assert.deepEqual(
    readFileSync(new URL('../' + app.icon, import.meta.url)),
    readFileSync(new URL('../../desktop/packaging/icon.png', import.meta.url)),
  );
  const [, camera] = app.plugins.find(([name]) => name === 'expo-camera');
  assert.match(camera.cameraPermission, /scan/);
  assert.match(camera.microphonePermission, /lessons/);
});

test('only Android 9 and older can request storage for system downloads', async () => {
  const { default: app } = await import('../app.config.ts');
  const permission = 'android.permission.WRITE_EXTERNAL_STORAGE';
  assert.ok(!app.android.blockedPermissions.includes(permission));
  const { default: plugin } = await import('../withWebView.cjs');
  const config = plugin({ name: 'Test', slug: 'test' });
  const manifest = { 'uses-permission': [{ $: { 'android:name': permission } }] };
  await config.mods.android.manifest({ modResults: { manifest }, modRequest: {} });
  assert.deepEqual(manifest['uses-permission'], [
    { $: { 'android:name': permission, 'android:maxSdkVersion': '28' } },
  ]);
});

test('build settings replace both platform identities and the icon', async () => {
  process.env.APP_NAME = 'Harbor Learning';
  process.env.APP_ID = 'org.example.harbor';
  process.env.APP_ICON = './harbor.png';
  const { default: app } = await import('../app.config.ts?harbor');
  assert.equal(app.name, process.env.APP_NAME);
  assert.equal(app.android.package, process.env.APP_ID);
  assert.equal(app.ios.bundleIdentifier, process.env.APP_ID);
  assert.equal(app.icon, process.env.APP_ICON);
});
