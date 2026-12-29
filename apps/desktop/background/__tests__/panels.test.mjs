import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { clipboard, dialog, handlers } from './electron.mjs';
import { coverPath } from '../../chrome/covers.mjs';
import { dueLabel } from '../../today/dates.mjs';
import { reminderDetails } from '../presentation.mjs';
import { DEFAULTS } from '../../reminders/policy.mjs';

const hooks = registerHooks({
  resolve(name, context, next) {
    return name === 'electron'
      ? { shortCircuit: true, url: import.meta.resolve('./electron.mjs') }
      : next(name, context);
  },
});
const { preferences } = await import('../preferences.mjs');
const { popupBounds } = await import('../popover.mjs');
const { trayTone } = await import('../tray.mjs');
await import('../notice.mjs');
hooks.deregister();

test('all settings routes reuse one window and reject stale and cross-panel requests', async () => {
  const saved = [];
  const site = {
    data: { address: 'https://learn.example/' },
    label: () => 'School',
    monitor: { preferences: () => DEFAULTS, save: (options) => saved.push(options) },
  };
  const show = preferences({ active: () => site, find: () => site, labels: () => [] });
  const win = show();
  const sender = win.webContents;
  const event = { sender, senderFrame: sender.mainFrame };
  const pane = () => handlers.get('settings-pane')(event);
  assert.equal((await pane()).pane, 'general');
  for (const key of ['calendar', 'shortcut', 'sites', 'notifications']) {
    handlers.get('settings-open')(event, key);
    assert.equal(show(key), win);
    assert.equal((await pane()).pane, key);
  }
  assert.equal(handlers.get('get-reminders')(event).name, 'School');
  handlers.get('save-reminders')(event, DEFAULTS);
  assert.deepEqual(saved, [DEFAULTS]);
  handlers.get('settings-open')(event, '../waiting');
  assert.equal((await pane()).pane, 'notifications');
  for (const name of ['desktop-remove', 'notice-open', 'bind', 'calendar-link']) {
    assert.throws(() => handlers.get(name)(event), /local window/);
  }
  const save = handlers.get('save-reminders');
  assert.throws(() => save({ ...event, senderFrame: { ...sender.mainFrame } }, {}));
  assert.throws(() => save({ ...event, sender: {} }, {}));
  show('general');
  assert.throws(() => save(event, {}));
  win.destroy();
  assert.throws(pane);
  assert.deepEqual(saved, [DEFAULTS]);
});

test('Calendar follows the company on screen', async () => {
  const address = 'https://learn.example/';
  const site = { data: { address } };
  const show = preferences({ active: () => site, labels: () => [] });
  const win = show('calendar');
  const sender = win.webContents;
  const read = () =>
    handlers.get('calendar-link')({ sender, senderFrame: sender.mainFrame }, 'read');
  const pane = () => handlers.get('settings-pane')({ sender, senderFrame: sender.mainFrame });
  assert.equal((await pane()).name, undefined);
  assert.equal(await read(), 'window');
  const id = '65a86b38-2a1a-451d-988b-0ea7431f39e0';
  const cookies = Object.assign(new EventEmitter(), { get: async () => [{ value: id }] });
  const page = Object.assign(new EventEmitter(), {
    session: { cookies },
    isDestroyed: () => false,
    getURL: () => address,
    isLoadingMainFrame: () => false,
    getTitle: () => 'Home · School',
    executeJavaScriptInIsolatedWorld: async (world) => (world === 1001 ? id : { id, since: null }),
  });
  Object.assign(site, {
    window: Object.assign(new EventEmitter(), { webContents: page, isDestroyed: () => false }),
  });
  assert.equal((await pane()).name, 'School');
  assert.equal(await read(), 'new');
  assert.equal(await read(), 'new');
  assert.equal(cookies.listenerCount('changed'), 1);
  show('general');
  assert.equal(cookies.listenerCount('changed'), 0);
  win.destroy();
});

test('Calendar follows the company on screen', async () => {
  const address = 'https://learn.example/first';
  const first = '65a86b38-2a1a-451d-988b-0ea7431f39e0';
  const second = '92e82ca8-98d9-435e-a496-4d0bd7e45bf0';
  let id = second;
  let cookie = id;
  let title = 'Courses · Second school';
  let since = null;
  let afterRead;
  const requests = [];
  const copies = [];
  const cookies = Object.assign(new EventEmitter(), {
    get: async () => [{ value: cookie }],
  });
  const page = Object.assign(new EventEmitter(), {
    session: { cookies },
    isDestroyed: () => false,
    isLoadingMainFrame: () => false,
    mainFrame: {},
    getURL: () => 'https://learn.example/courses',
    getTitle: () => title,
    executeJavaScriptInIsolatedWorld: async (_world, [script]) =>
      runInNewContext(script.code, {
        location: { origin: 'https://learn.example' },
        document: { title },
        localStorage: { getItem: () => id },
        AbortSignal: { timeout() {} },
        fetch: async (url, { method }) => {
          requests.push([method, url]);
          if (method === 'POST') {
            since = '2026-08-01T10:00:00.000Z';
          } else {
            afterRead?.();
          }
          const link = 'https://learn.example/learner-api/calendar/' + 'x'.repeat(43) + '.ics';
          return { ok: true, json: async () => ({ since, url: link }) };
        },
      }),
  });
  const site = {
    data: { address, homeId: first, name: 'First school', publicName: true },
    label: () => 'First school',
    window: Object.assign(new EventEmitter(), { webContents: page, isDestroyed: () => false }),
  };
  Object.assign(clipboard, { writeText: (value) => copies.push(value) });
  const show = preferences({ active: () => site, labels: () => [site] });
  const win = show('calendar');
  win.isDestroyed = () => false;
  const sender = win.webContents;
  const event = { sender, senderFrame: sender.mainFrame };
  const pane = () => handlers.get('settings-pane')(event);
  const act = (action) => handlers.get('calendar-link')(event, action);
  let dialogs = 0;
  let duringSave;
  Object.assign(dialog, {
    showSaveDialog: async () => {
      dialogs++;
      return duringSave?.() ?? { canceled: true };
    },
  });
  const save = () =>
    handlers.get('learning-time')(event, {
      day: '2027-01-04',
      start: '09:00',
      end: '09:30',
      weeks: 1,
    });
  assert.equal((await pane()).name, 'Second school');
  id = cookie = first;
  assert.equal(await act('read'), 'window');
  assert.equal((await pane()).name, undefined);
  assert.equal(await act('read'), 'window');
  assert.deepEqual(requests, []);
  id = cookie = second;
  assert.equal((await pane()).name, 'Second school');
  assert.equal(await save(), '');
  assert.equal(await act('read'), 'new');
  assert.equal(await act('make'), 'ready');
  assert.equal(await act('copy'), 'copied');
  assert.ok(requests.every(([, url]) => url.endsWith('?lms=' + second)));
  requests.length = 0;
  cookie = first;
  assert.equal(await act('copy'), 'window');
  assert.equal(await save(), 'window');
  assert.equal(dialogs, 1);
  cookie = second;
  await pane();
  id = cookie = first;
  for (const action of ['read', 'make', 'replace', 'copy']) {
    assert.equal(await act(action), 'window');
  }
  assert.deepEqual(requests, []);
  assert.equal(copies.length, 1);
  id = cookie = second;
  await pane();
  title = 'Courses · Other school';
  assert.equal(await act('replace'), 'window');
  assert.deepEqual(requests, []);
  title = 'Courses · Second school';
  await pane();
  assert.equal(await act('read'), 'existing');
  afterRead = () => (cookie = first);
  assert.equal(await act('replace'), 'window');
  assert.ok(requests.every(([method]) => method === 'GET'));
  cookie = second;
  await pane();
  duringSave = () => {
    cookie = first;
    return { canceled: false, filePath: 'event.txt' };
  };
  assert.equal(await save(), 'window');
  title = 'Courses';
  assert.equal((await pane()).name, undefined);
  assert.equal(await act('read'), 'window');
  win.destroy();
});

test('popover stays in the work area even on a small secondary screen', () => {
  const area = { x: -340, y: 0, width: 340, height: 400 };
  const owner = { x: -380, y: 10, width: 360 };
  assert.deepEqual(popupBounds(area, owner, 900), { x: -340, y: 8, width: 340, height: 384 });
  assert.deepEqual(
    popupBounds({ x: 0, y: 0, width: 1440, height: 900 }, { x: 0, y: 0, width: 1440 }, 230),
    { x: 1052, y: 48, width: 380, height: 230 },
  );
});

test('due labels, course-specific notices and reminder choices use UTC deadlines', () => {
  const now = Date.UTC(2026, 11, 29, 12);
  const tomorrow = Date.UTC(2026, 11, 30);
  assert.equal(dueLabel(tomorrow - 1, now), 'Due today');
  assert.equal(dueLabel(tomorrow, now), 'Due tomorrow');
  assert.equal(dueLabel(Date.UTC(2026, 11, 21), now), 'Overdue since Dec 21');
  assert.equal(dueLabel(tomorrow + 86400000, now), 'Due Thursday');
  const id = '65a86b38-2a1a-451d-988b-0ea7431f39e0';
  const key = '92e82ca8-98d9-435e-a496-4d0bd7e45bf0';
  const row = {
    available: true,
    course: { id, title: 'Fire safety basics' },
    state: 'in_progress',
    enrolmentId: key,
    dueAt: new Date(tomorrow - 1).toISOString(),
  };
  const event = { title: 'Course reminder', ids: [id] };
  assert.deepEqual(reminderDetails(event, [row], now), {
    title: 'Fire safety basics is due today',
    key,
    action: 'Continue',
  });
  assert.deepEqual(reminderDetails({ ...event, ids: [id, 'other'] }, [row], now), {});
  assert.deepEqual(reminderDetails(event, [], now), {});
});

test('course cover keys can only resolve to bundled photos', () => {
  assert.match(coverPath('desk-forest'), /photos\/desk-forest.webp$/);
  for (const value of ['https://learn.example/photo', '../desk-forest', null, 'constructor']) {
    assert.equal(coverPath(value), undefined);
  }
});

test('dark system trays use light artwork while macOS uses a template', () => {
  assert.equal(trayTone(false, true), 'light');
  assert.equal(trayTone(false, false), 'dark');
  assert.equal(trayTone(true, true), 'dark');
  assert.equal(trayTone(true, false), 'dark');
});
