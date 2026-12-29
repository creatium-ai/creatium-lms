import assert from 'node:assert/strict';
import test from 'node:test';
import { EventEmitter } from 'node:events';
import { Monitor } from '../monitor.mjs';
import { watchAccount } from '../account.mjs';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { backgroundCourses, read } from '../reader.mjs';
import { newSite, openStore } from '../store.mjs';

const address = 'https://learn.example.org/one';
const id = '65a86b38-2a1a-451d-988b-0ea7431f39e0';

test('only the fixed learner endpoint in this partition is queried, including on subsequent pages', async () => {
  const requests = [];
  const request = async (url, init) => {
    requests.push(url);
    assert.equal(init.redirect, 'error');
    assert.equal(init.credentials, 'same-origin');
    assert.equal(init.origin, 'https://learn.example.org');
    assert.equal(init.cache, 'no-store');
    return {
      ok: true,
      status: 200,
      json: () => ({
        items: [],
        nextCursor: requests.length === 1 ? 'x&lms=other' : null,
      }),
    };
  };
  assert.equal(await backgroundCourses(request, address, 'not-an-id'), null);
  assert.deepEqual(await backgroundCourses(request, address, id), { id, items: [] });
  const base = 'https://learn.example.org/learner-api/me/courses?lms=' + id;
  assert.deepEqual(requests, [base, base + '&cursor=x%26lms%3Dother']);
});

test('without an LMS window only manual reads include course titles', async () => {
  const site = { data: { address, id, homeId: id } };
  const title = 'Field notes'.repeat(20);
  const request = async () => ({
    ok: true,
    json: () => ({ items: [{ course: { id, title } }] }),
  });
  const manual = await read(site, false, request);
  assert.deepEqual(manual.items[0].course, { id, title: title.slice(0, 160) });
  const automatic = await read(site, true, request);
  assert.deepEqual(automatic.items[0].course, { id });
});

test('auth failures stop polling, temporary failures leave the schedule intact', async () => {
  const result = (status) => backgroundCourses(async () => ({ status, ok: false }), address, id);
  assert.equal(await result(401), null);
  assert.equal(await result(403), null);
  await assert.rejects(result(503));
  await assert.rejects(result(429));
});

test('only a busy or unavailable LMS sets a retry delay', async () => {
  for (const status of [429, 503, 500]) {
    const request = async () => ({ status, ok: false, retryAfter: '7200' });
    await assert.rejects(backgroundCourses(request, address, id), (error) => {
      assert.ok(error instanceof Error);
      assert.equal(
        'retryAfter' in error ? error.retryAfter : undefined,
        status === 500 ? undefined : '7200',
      );
      return true;
    });
  }
});

test('partition identities and pause persist independently for companies on the same host', () => {
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'lms-store-')), 'background.json');
  const { data, commit } = openStore(file);
  const first = newSite(address);
  const second = newSite('https://learn.example.org/two');
  assert.notEqual(first.partition, second.partition);
  data.sites.push(first, second);
  data.pause = Date.now() + 3600000;
  commit();
  assert.deepEqual(openStore(file).data, data);
  data.sites.shift();
  commit();
  assert.deepEqual(openStore(file).data.sites, [second]);
  assert.ok(!readFileSync(file, 'utf8').includes(first.partition));
  assert.notEqual(newSite(address).partition, first.partition);
});

test('a background tick can verify a saved home alone but never a signed-out one', async () => {
  const data = { address, homeId: id, options: { enabled: true } };
  const cookies = Object.assign(new EventEmitter(), { get: async () => [] });
  const site = { data, session: { cookies } };
  const urls = [];
  const request = async (_, url) => {
    urls.push(url);
    return { ok: true, json: () => ({ items: [] }) };
  };
  const monitor = new Monitor(data, {
    read: (automatic) => read(site, automatic, request),
    power: () => ({}),
    pause: () => 0,
    commit() {},
    close() {},
    show: () => new EventEmitter(),
  });
  watchAccount(Object.assign(site, { monitor }));
  monitor.clock = () => Date.now() + 3600000;
  await monitor.tick();
  assert.equal(data.id, id);
  const cookie = { domain: 'learn.example.org', path: '/', name: 'lms_company' };
  cookies.emit('changed', {}, cookie, 'expired', true);
  assert.equal(data.id, id);
  assert.equal((await monitor.refresh(true)).id, id);
  monitor.reset();
  await monitor.tick();
  assert.equal(await monitor.refresh(true), null);
  assert.deepEqual(
    urls,
    Array(2).fill('https://learn.example.org/learner-api/me/courses?lms=' + id),
  );
});
