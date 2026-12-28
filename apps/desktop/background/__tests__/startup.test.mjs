import assert from 'node:assert/strict';
import test from 'node:test';
import { startupControl } from '../startup.mjs';

for (const platform of ['win32', 'darwin']) {
  test(platform + ' startup stays off until explicitly enabled and is reversible', () => {
    /** @type {import('electron').Settings} */
    let saved;
    const app = {
      name: 'Study',
      isPackaged: true,
      getLoginItemSettings: () => saved ?? { openAtLogin: false },
      setLoginItemSettings: (options) => {
        saved = options;
      },
    };
    const control = startupControl(app, platform, 'app.exe');
    assert.equal(control.read(), false);
    assert.equal(saved, undefined);
    assert.throws(() => control.set('true'));
    control.set(true);
    assert.equal(control.read(), true);
    const current = app.getLoginItemSettings();
    if (platform === 'darwin') {
      assert.deepEqual(saved, { openAtLogin: true });
    } else {
      assert.equal(current.name, 'Study');
      assert.deepEqual(current.args, ['--background']);
      assert.equal(current.path, 'app.exe');
    }
    control.set(false);
    assert.equal(control.read(), false);
  });
}

test('portable Windows builds leave login settings alone', () => {
  const control = startupControl({ isPackaged: true }, 'win32', 'app.exe', 'portable.exe');
  assert.equal(control.supported, false);
  assert.equal(control.read(), false);
  assert.throws(() => control.set(true), /Unsupported/);
});

test('reports a login item blocked by the system', () => {
  const control = startupControl(
    {
      isPackaged: true,
      setLoginItemSettings() {},
      getLoginItemSettings: () => ({ openAtLogin: false }),
    },
    'win32',
    'app.exe',
  );
  assert.throws(() => control.set(true), /did not change/);
});
