import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { nativeInstaller } from '../updates/publisher.mjs';
import { updateCache } from '../updates/cache.mjs';
import { candidate, DAY, endpoint, newer, startUpdates } from '../updates/rules.mjs';

const fixture = Buffer.from('inert test data');
const file = {
  name: 'Setup.exe',
  sha256: createHash('sha256').update(fixture).digest('hex'),
  bytes: fixture.length,
};
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const config = {
  base: 'https://files.example.org/releases',
  platform: 'windows',
  publicKey: publicKey.export({ format: 'der', type: 'spki' }).toString('base64'),
};

function envelope(version = '1.10.0', asset = file, platform = 'windows') {
  const bytes = Buffer.from(JSON.stringify({ version, [platform]: asset }));
  return JSON.stringify({
    payload: bytes.toString('base64'),
    signature: sign(null, bytes, privateKey).toString('base64'),
  });
}

test('only strictly newer stable versions, comparing whole numbers', () => {
  assert.ok(newer('1.10.0', '1.9.9'));
  assert.ok(newer('2.0.0', '1.99.99'));
  for (const version of [
    '1.0.0',
    '0.99.9',
    '1.0.1-test',
    'v4.0.0',
    '2.00.0',
    '2.0.0.1',
    '2.0',
    null,
  ]) {
    assert.equal(newer(version, '1.0.0'), false);
  }
  assert.equal(newer('1.0.0', 'unknown'), false);
});

test('rejects missing and tampered signatures and unsafe download locations', () => {
  const valid = envelope();
  assert.equal(candidate(valid, config, '1.9.0').version, '1.10.0');
  assert.equal(candidate(valid, config, '2.0.0'), null);
  assert.throws(() => candidate('{}', config, '1.0.0'));
  const altered = { ...JSON.parse(valid), payload: JSON.parse(envelope('9.0.0')).payload };
  assert.throws(() => candidate(JSON.stringify(altered), config, '1.0.0'));
  for (const name of ['../Setup.exe', 'https://other.example.org/file.exe', 'Apple.dmg']) {
    assert.throws(() => candidate(envelope('2.0.0', { ...file, name }), config, '1.0.0'));
  }
  assert.throws(() => candidate(valid, { ...config, platform: 'intel' }, '1.0.0'));
  for (const base of ['http://example.org', 'https://user@example.org', 'file:///tmp/']) {
    assert.throws(() => endpoint(base, 'release.json'));
  }
});

test('disabled is inert; check at startup and every day, never on ordinary quit', async () => {
  assert.equal(await startUpdates(null), false);
  let checks = 0,
    installs = 0,
    interval;
  /** @type {() => Promise<void>} */
  let callback;
  const service = {
    every: (ms, fn) => {
      interval = ms;
      callback = fn;
    },
    stage: async () => {
      checks++;
      return '1.10.0';
    },
    applyPending: async () => {
      installs++;
      return false;
    },
    restartNow: async () => false,
  };
  assert.equal(await startUpdates(service), false);
  await setImmediate();
  assert.equal(interval, DAY);
  assert.equal(checks, 1);
  assert.equal(installs, 1);
  await callback();
  assert.equal(checks, 2);
  assert.equal(installs, 1);
  service.restartNow = async () => true;
  await callback();
  assert.equal(installs, 2);
  service.applyPending = async () => true;
  assert.equal(await startUpdates(service), true);
  assert.equal(checks, 3);
});

async function mockCache(t, platform = 'windows') {
  const folder = await mkdtemp(join(tmpdir(), 'desktop-test-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const state = { metadata: envelope(), content: fixture, checks: 0, runs: 0, refuse: false };
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.redirect, 'error');
    assert.equal(options.credentials, 'omit');
    return new globalThis.Response(
      url.href.endsWith('release.json') ? state.metadata : state.content,
    );
  });
  const start = (current = '1.0.0') =>
    updateCache({
      config: { ...config, platform },
      folder,
      current,
      async checkPublisher() {
        state.checks++;
        if (state.refuse) {
          throw new Error('Untrusted publisher');
        }
      },
      async install() {
        state.runs++;
      },
    });
  return { cache: start(), start, folder, state, path: join(folder, file.sha256 + '.exe') };
}

test('deferred installation rechecks the signed hash and OS publisher on next start', async (t) => {
  const { cache, state } = await mockCache(t);
  assert.equal(await cache.stage(), '1.10.0');
  assert.equal(state.runs, 0);
  state.metadata = envelope('1.1.0');
  assert.equal(await cache.stage(), null);
  assert.equal(await cache.applyPending(), true);
  assert.equal(state.checks, 2);
  assert.equal(state.runs, 1);
  assert.equal(await cache.applyPending(), false);
});

test('bad sizes, hashes, replaced files and untrusted publishers never install', async (t) => {
  const { cache, state, path } = await mockCache(t);
  for (const bytes of [Buffer.alloc(1), Buffer.alloc(file.bytes), Buffer.alloc(file.bytes + 1)]) {
    state.content = bytes;
    await assert.rejects(cache.stage());
  }
  state.content = fixture;
  state.refuse = true;
  await assert.rejects(cache.stage());
  assert.equal(await cache.applyPending(), false);
  state.refuse = false;
  await cache.stage();
  await writeFile(path, 'changed');
  await assert.rejects(cache.applyPending());
  await cache.stage();
  state.refuse = true;
  await assert.rejects(cache.applyPending());
  assert.equal(state.runs, 0);
});

test('a failed check stays quiet and a pending handoff does not block the next retry', async () => {
  /** @type {() => Promise<void>} */
  let tick;
  let attempts = 0;
  const service = {
    every: (_, fn) => {
      tick = fn;
    },
    applyPending: async () => {
      throw new Error('corrupt');
    },
    stage: async () => {
      attempts++;
      throw new Error('offline');
    },
  };
  assert.equal(await startUpdates(service), false);
  await setImmediate();
  await tick();
  assert.equal(attempts, 2);
});

test('missing OS identities fail closed before launching a system tool', async () => {
  for (const platform of ['windows', 'apple', 'intel']) {
    const { checkPublisher } = nativeInstaller({}, { platform });
    await assert.rejects(checkPublisher('sample', { version: '1.0.0' }), /Missing/);
  }
});

test('the signed chip choice is respected even for two disk images', () => {
  const apple = { ...file, name: 'Apple.dmg' };
  const intel = { ...file, name: 'Intel.dmg' };
  const bytes = Buffer.from(JSON.stringify({ version: '1.1.0', apple, intel }));
  const manifest = JSON.stringify({
    payload: bytes.toString('base64'),
    signature: sign(null, bytes, privateKey).toString('base64'),
  });
  for (const platform of ['apple', 'intel']) {
    assert.equal(
      candidate(manifest, { ...config, platform }, '1.0.0').name,
      platform === 'apple' ? apple.name : intel.name,
    );
  }
});

for (const platform of ['windows', 'apple']) {
  test(
    platform + ' removes used installers on the next start and keeps pending files',
    async (t) => {
      const { start, folder, state } = await mockCache(t, platform);
      const suffix = platform === 'windows' ? '.exe' : '.dmg';
      const directory = 'd'.repeat(64) + suffix;
      await mkdir(join(folder, directory));
      await writeFile(join(folder, 'notes' + suffix), 'keep');
      const keep = [directory, 'notes' + suffix];
      const contents = async () => (await readdir(folder)).sort();
      let cache = start();
      for (const version of ['1.1.0', '1.2.0', '1.3.0']) {
        state.content = Buffer.from(version);
        const sha256 = createHash('sha256').update(state.content).digest('hex');
        const asset = { name: 'Setup' + suffix, bytes: state.content.length, sha256 };
        state.metadata = envelope(version, asset, platform);
        assert.equal(await cache.stage(), version);
        await cache.cleanup();
        assert.deepEqual(await contents(), [...keep, 'pending.json', sha256 + suffix].sort());
        assert.equal(await cache.applyPending(), true);
        assert.deepEqual(await contents(), [...keep, sha256 + suffix].sort());
        cache = start(version);
        await cache.cleanup();
        assert.deepEqual(await contents(), keep);
      }
      assert.equal(state.runs, 3);
    },
  );
}
