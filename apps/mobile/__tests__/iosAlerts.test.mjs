import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath, URL } from 'node:url';
import test from 'node:test';

const root = fileURLToPath(new URL('..', import.meta.url));
const expo = createRequire(createRequire(import.meta.url).resolve('expo/package.json'));
const cli = createRequire(expo.resolve('@expo/cli/package.json'));
const prebuild = cli.resolve('@expo/prebuild-config');
const { getPrebuildConfigAsync } = cli('@expo/prebuild-config');
const { compileModsAsync } = createRequire(prebuild)('@expo/config-plugins');

// Alerts are for Android only. An iPhone build that still asks for them cannot be signed by a
// company whose Apple account has no push set up.
test('an iPhone build asks for no push notifications', async () => {
  const { exp } = await getPrebuildConfigAsync(root, { platforms: ['ios'] });
  const { ios } = await compileModsAsync(exp, {
    projectRoot: root,
    platforms: ['ios'],
    introspect: true,
    assertMissingModProviders: false,
  });
  assert.equal(ios.entitlements?.['aps-environment'], undefined);
});
