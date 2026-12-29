/* global Response */
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { URL } from 'node:url';
import test from 'node:test';
import { publicLook, safePicture, picturePNG } from '../look.mjs';
import { ico, linkName, shortcuts } from '../company-links.mjs';
import { firstLoad } from '../chrome/start.mjs';

const home = 'https://learn.example/acme';
const base = '/learner-api/companies/acme';
const icon = base + '/icon?v=65a86b38-2a1a-451d-988b-0ea7431f39e0';
const png = readFileSync(new URL('../background/book-dark.png', import.meta.url));
const reply = (type, body) => new Response(body, { headers: { 'Content-Type': type } });

test('public look is anonymous, tied to the home path and restricted to its own icon route', async () => {
  const read = (picture) =>
    publicLook(home, async (url, init) => {
      assert.equal(url, 'https://learn.example' + base + '/look');
      assert.equal(init.credentials, 'omit');
      assert.equal(init.redirect, 'error');
      return Response.json({ name: 'Acme', icon: picture, colors: { main: '#10515A' } });
    });
  assert.deepEqual(await read(icon), {
    name: 'Acme',
    picture: 'https://learn.example' + icon,
    color: '#10515A',
  });
  assert.equal((await read(null)).picture, null);
  for (const bad of [
    '//other.example' + icon,
    icon.replace('acme', 'other'),
    icon + '#x',
    icon + '&q=test',
    'data:image/svg+xml,bad',
  ]) {
    assert.equal((await read(bad)).picture, undefined);
  }
  assert.equal(await publicLook(home + '/other', assert.fail), undefined);
  assert.equal(
    await publicLook(home, async () => Response.json({ name: 'Acme\u202e' })),
    undefined,
  );
});

test('rejects oversized bodies, mismatched media, scripts and bad dimensions before decoding', async () => {
  const wide = Buffer.from(png);
  wide.writeUInt32BE(10000, 16);
  assert.equal(safePicture('image/png', wide), false);
  assert.equal(safePicture('image/jpeg', png), false);
  assert.equal(safePicture('image/png', Buffer.alloc(50)), false);
  assert.equal(safePicture('image/svg+xml', png), false);
  await assert.rejects(
    picturePNG(icon, async () => reply('image/png', Buffer.alloc(614401)), assert.fail),
  );
  assert.equal(
    await picturePNG(icon, async () => reply('image/png', wide), assert.fail),
    undefined,
  );
  assert.equal(
    await picturePNG(
      icon,
      async () => reply('image/png', png),
      () => null,
    ),
    undefined,
  );
  assert.deepEqual(
    await picturePNG(
      icon,
      async () => reply('image/png', png),
      () => png,
    ),
    png,
  );
});

test('Windows links use plain basenames and an ICO containing only the local PNG', () => {
  assert.equal(linkName('../Acme:\\*?<>|'), 'Acme');
  const result = ico(png, { width: 256, height: 256 });
  assert.equal(result.readUInt32LE(18), 22);
  assert.equal(result.readUInt32LE(14), png.length);
  assert.deepEqual(result.subarray(22), png);
});

test('offline first open retries the same saved home without a second window', async () => {
  const phases = [];
  const win = { isDestroyed: () => false, isFocused: () => false };
  const site = {
    window: win,
    data: { address: home },
    refreshBar() {
      phases.push(this.phase);
    },
  };
  let loads = 0;
  const load = async (target, address) => {
    assert.equal(target, win);
    assert.equal(address, home);
    return ++loads === 2 ? 'ready' : 'offline';
  };
  assert.equal(await firstLoad(site, load, () => {}), false);
  site.retry();
  site.retry();
  assert.ok(await site.opening);
  assert.deepEqual(phases, ['loading', 'offline', 'loading', 'ready']);
});

test('reopening a shared address selects the verified home even after a switch', async () => {
  const address = 'https://learn.example/learner';
  const homeId = '65a86b38-2a1a-451d-988b-0ea7431f39e0';
  const window = { isDestroyed: () => false, isFocused: () => false };
  const site = { window, data: { address, homeId }, refreshBar() {} };
  const load = async (_, url) => {
    assert.equal(url, 'https://learn.example/account/lms/open?id=' + homeId);
    return 'ready';
  };
  await firstLoad(site, load, () => {});
});

test('renaming and removing companies only replaces the installed app’s own links', (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'lms-links-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const programs = join(folder, 'Microsoft', 'Windows', 'Start Menu', 'Programs');
  mkdirSync(programs, { recursive: true });
  const app = { getPath: () => folder };
  const shell = {
    writeShortcutLink(file, operation, value) {
      assert.equal(operation, 'create');
      writeFileSync(file, JSON.stringify(value));
      return true;
    },
    readShortcutLink(file) {
      return JSON.parse(readFileSync(file, 'utf8'));
    },
  };
  const one = { data: { partition: 'first' }, label: () => 'Acme' };
  const two = { data: { partition: 'second' }, label: () => 'Acme West' };
  const suffix = ' (Your LMS Test).lnk';
  const unrelated = join(folder, 'Other' + suffix);
  writeFileSync(unrelated, JSON.stringify({ target: 'another.exe', args: '--lms-id=other' }));
  shortcuts(app, [one, two], shell, 'app.exe');
  for (const dir of [folder, programs]) {
    const link = shell.readShortcutLink(join(dir, 'Acme' + suffix));
    assert.equal(link.target, 'app.exe');
    assert.equal(link.args, '--lms-id=first');
  }
  two.label = () => 'Acme East';
  shortcuts(app, [two], shell, 'app.exe');
  for (const dir of [folder, programs]) {
    assert.ok(!existsSync(join(dir, 'Acme' + suffix)));
    assert.ok(!existsSync(join(dir, 'Acme West' + suffix)));
    assert.ok(existsSync(join(dir, 'Acme East' + suffix)));
  }
  assert.ok(existsSync(unrelated));
});
