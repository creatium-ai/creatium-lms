import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { clipboard, dialog, handlers, shell } from './electron.mjs';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const hooks = registerHooks({
  resolve(name, context, next) {
    return name === 'electron'
      ? { shortCircuit: true, url: import.meta.resolve('./electron.mjs') }
      : next(name, context);
  },
});
const { preferences } = await import('../preferences.mjs');
hooks.deregister();
const origin = 'https://learn.example';
const first = '65a86b38-2a1a-451d-988b-0ea7431f39e0';
const second = '92e82ca8-98d9-435e-a496-4d0bd7e45bf0';

function owner(state, requests) {
  let since = null;
  const cookies = Object.assign(new EventEmitter(), {
    get: async () => [{ value: state.cookie }],
  });
  const page = Object.assign(new EventEmitter(), {
    session: { cookies },
    isDestroyed: () => false,
    isLoadingMainFrame: () => false,
    mainFrame: {},
    getURL: () => origin + state.path,
    getTitle: () => state.title,
    executeJavaScriptInIsolatedWorld: async (_world, [script]) =>
      runInNewContext(script.code, {
        location: { origin: 'https://learn.example' },
        document: { title: state.title },
        localStorage: { getItem: () => state.id },
        AbortSignal: { timeout() {} },
        fetch: async (url, { method }) => {
          requests.push([method, url]);
          if (method === 'POST') {
            since = '2026-08-01T10:00:00.000Z';
          } else {
            state.afterRead?.();
          }
          const link = 'https://learn.example/learner-api/calendar/' + 'x'.repeat(43) + '.ics';
          return { ok: true, json: async () => ({ since, url: link }) };
        },
      }),
  });
  return {
    data: { address: origin + '/first', homeId: first, name: 'First school', publicName: true },
    label: () => 'First school',
    window: Object.assign(new EventEmitter(), { webContents: page, isDestroyed: () => false }),
  };
}

function calendar(t) {
  const state = {
    id: second,
    cookie: second,
    title: 'Courses · Second school',
    path: '/courses',
    dialogs: 0,
    afterRead: undefined,
    duringSave: undefined,
  };
  const copies = [];
  const requests = [];
  const site = owner(state, requests);
  Object.assign(clipboard, { writeText: (value) => copies.push(value) });
  const show = preferences({ active: () => site, labels: () => [site] });
  const win = show('calendar');
  win.isDestroyed = () => false;
  const sender = win.webContents;
  const event = { sender, senderFrame: sender.mainFrame };
  const pane = () => handlers.get('settings-pane')(event);
  const act = (action) => handlers.get('calendar-link')(event, action);
  t.after(() => win.destroy());
  Object.assign(dialog, {
    showSaveDialog: async () => {
      state.dialogs++;
      return state.duringSave?.() ?? { canceled: true };
    },
  });
  const save = () =>
    handlers.get('learning-time')(event, {
      day: '2027-01-04',
      start: '09:00',
      end: '09:30',
      weeks: 1,
    });
  return { state, pane, act, save, requests, copies };
}

test('Calendar checks the current company even when both names match', async (t) => {
  const { state, pane, act, save, requests, copies } = calendar(t);
  state.title = 'Courses · First school';
  assert.equal((await pane()).name, 'First school');
  state.id = state.cookie = first;
  assert.equal(await act('read'), 'window');
  assert.deepEqual(requests, []);
  assert.equal((await pane()).name, 'First school');
  state.id = state.cookie = second;
  state.title = 'Courses · Second school';
  assert.equal((await pane()).name, 'Second school');
  assert.equal(await save(), '');
  assert.equal(await act('read'), 'new');
  assert.equal(await act('make'), 'ready');
  assert.equal(await act('copy'), 'copied');
  assert.ok(requests.every(([, url]) => url.endsWith('?lms=' + second)));
  requests.length = 0;
  state.cookie = first;
  assert.equal(await act('copy'), 'window');
  assert.equal(await save(), 'window');
  assert.equal(state.dialogs, 1);
  state.cookie = second;
  await pane();
  state.id = state.cookie = first;
  for (const action of ['read', 'make', 'replace', 'copy']) {
    assert.equal(await act(action), 'window');
  }
  assert.deepEqual(requests, []);
  assert.equal(copies.length, 1);
});

test('Calendar checks the ID during link requests and file saves, even after a rename', async (t) => {
  const { state, pane, act, save, requests } = calendar(t);
  await pane();
  state.title = 'Courses · Other school';
  assert.equal(await act('read'), 'new');
  state.afterRead = () => (state.cookie = first);
  assert.equal(await act('make'), 'window');
  assert.ok(requests.every(([method]) => method === 'GET'));
  state.cookie = second;
  await pane();
  state.duringSave = () => {
    state.cookie = first;
    return { canceled: false, filePath: 'event.txt' };
  };
  assert.equal(await save(), 'window');
});

test('Calendar keeps the saved label off account pages and other companies’ admin pages', async (t) => {
  const { state, pane, act } = calendar(t);
  state.path = '/admin';
  assert.equal((await pane()).name, 'learn.example');
  state.path = '/account/lms';
  assert.equal((await pane()).name, undefined);
  assert.equal(await act('read'), 'window');
});

test('an admin can make a link and save a learning time under the verified saved name', async (t) => {
  const { state, pane, act, save, requests } = calendar(t);
  Object.assign(state, {
    id: first,
    cookie: first,
    path: '/admin/people',
    title: 'People · Admin',
  });
  assert.equal((await pane()).name, 'First school');
  assert.equal(await act('read'), 'new');
  assert.equal(await act('make'), 'ready');
  assert.ok(requests.every(([, url]) => url.endsWith('?lms=' + first)));
  const dir = mkdtempSync(join(tmpdir(), 'learning-time-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const filePath = join(dir, 'event.ics');
  state.duringSave = () => ({ canceled: false, filePath });
  Object.assign(shell, { openPath: async () => '' });
  assert.match(await save(), /Saved/);
  assert.match(readFileSync(filePath, 'utf8'), /BEGIN:VEVENT/);
});
