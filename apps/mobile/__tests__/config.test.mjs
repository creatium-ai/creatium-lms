import assert from 'node:assert/strict';
import process from 'node:process';
import test from 'node:test';
import withWebView from '../withWebView.cjs';
import { readFileSync } from 'node:fs';
import { URL } from 'node:url';

test('alerts and the Android permission require the Firebase file', async () => {
  const permission = 'android.permission.POST_NOTIFICATIONS';
  delete process.env.GOOGLE_SERVICES_JSON;
  const { default: off } = await import('../app.config.ts?off');
  assert.equal(off.extra?.alerts, undefined);
  assert.equal(off.android.googleServicesFile, undefined);
  assert.ok(off.android.blockedPermissions.includes(permission));
  assert.ok(off.android.blockedPermissions.includes('com.google.android.c2dm.permission.RECEIVE'));
  process.env.GOOGLE_SERVICES_JSON = './harbor/google-services.json';
  const { default: on } = await import('../app.config.ts?on');
  assert.equal(on.android.googleServicesFile, process.env.GOOGLE_SERVICES_JSON);
  assert.equal(on.extra.alerts, true);
  assert.ok(!on.android.blockedPermissions.includes(permission));
  // The alert packages ask for these, and no part of the app uses them.
  for (const extra of ['android.permission.USE_BIOMETRIC', 'android.permission.READ_APP_BADGE']) {
    assert.ok(on.android.blockedPermissions.includes(extra));
  }
  delete process.env.GOOGLE_SERVICES_JSON;
});

test('Firebase background messages use the existing Android notification channel', async () => {
  assert.equal(withWebView({}).mods.android.manifest, undefined);
  const app = withWebView({ extra: { alerts: true } });
  const application = { $: { 'android:name': '.MainApplication' } };
  await app.mods.android.manifest({
    modResults: { manifest: { application: [application] } },
    modRequest: { platform: 'android', modName: 'manifest', introspect: false },
  });
  assert.deepEqual(application['meta-data'][0].$, {
    'android:name': 'com.google.firebase.messaging.default_notification_channel_id',
    'android:value': 'expo_notifications_fallback_notification_channel',
  });
});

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

test('the app blocks broad storage reads on Android', async () => {
  const { default: app } = await import('../app.config.ts');
  assert.ok(app.android.blockedPermissions.includes('android.permission.READ_EXTERNAL_STORAGE'));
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

test('a store build has its own version and build number', async () => {
  process.env.APP_VERSION = '2.1.0';
  process.env.APP_BUILD = '518400';
  const { default: app } = await import('../app.config.ts?store');
  assert.equal(app.version, '2.1.0');
  assert.equal(app.android.versionCode, 518400);
});
