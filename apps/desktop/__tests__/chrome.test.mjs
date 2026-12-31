import assert from 'node:assert/strict';
import test from 'node:test';
import { EventEmitter } from 'node:events';
import { fileURLToPath, URL } from 'node:url';
import { readFileSync } from 'node:fs';
import { mount, navigateTo, pageOf } from '../chrome/page.mjs';
import { fromPage, lockPage, titleBar } from '../chrome/frame.mjs';
import { due, navigate, shortcuts, state, viewActions } from '../chrome/actions.mjs';
import { restore } from '../background/restore.mjs';
import { name, icon } from '../brand.mjs';

function learnerPage(calls) {
  return Object.assign(new EventEmitter(), {
    isDestroyed: () => false,
    close: (options) => calls.push(options),
    focus: () => calls.push('focus'),
    loadURL: (url) => calls.push(url),
    getURL: () => 'https://learn.example.org/',
    getTitle: () => 'Home · My courses',
    isLoadingMainFrame: () => false,
    zoomLevel: 0,
    reload: () => calls.push('reload'),
    navigationHistory: {
      canGoBack: () => true,
      canGoForward: () => true,
      goBack: () => calls.push('back'),
      goForward: () => calls.push('forward'),
    },
  });
}

function fixture() {
  const calls = [];
  const page = learnerPage(calls);
  const bar = Object.assign(new EventEmitter(), {
    isFocused: () => false,
    focus: () => calls.push('bar'),
    send: (message) => calls.push(message),
  });
  const win = Object.assign(new EventEmitter(), {
    webContents: bar,
    isDestroyed: () => false,
    getContentBounds: () => ({ width: 800, height: 500 }),
    contentView: { addChildView: (view) => calls.push(view) },
    close: () => calls.push('closed'),
  });
  const view = { webContents: page, setBounds: (bounds) => calls.push(bounds) };
  mount(
    win,
    view,
    () => true,
    () => calls.push('quit'),
  );
  return { win, bar, page, view, calls };
}

test('the local bar and LMS have distinct targets, including during resize and full screen', () => {
  const { win, bar, page, view, calls } = fixture();
  assert.equal(pageOf(win), page);
  assert.equal(win.webContents, bar);
  assert.deepEqual(calls, [{ x: 0, y: 48, width: 800, height: 452 }, view]);
  page.emit('enter-html-full-screen');
  win.emit('resize');
  assert.deepEqual(calls.at(-1), { x: 0, y: 0, width: 800, height: 500 });
  page.emit('leave-html-full-screen');
  assert.deepEqual(calls.at(-1), calls[0]);
  navigateTo(win, 'https://learn.example.org/');
  assert.equal(calls.at(-1), page.getURL());
});

test('closing the shell waits for the LMS unload decision, then resumes Quit', () => {
  const { win, page, calls } = fixture();
  win.emit('close', { preventDefault: () => calls.push('wait') });
  assert.deepEqual(calls.slice(2), ['wait', { waitForBeforeUnload: true }]);
  Object.assign(page, { isDestroyed: () => true });
  page.emit('destroyed');
  assert.deepEqual(calls.slice(-2), ['closed', 'quit']);
});

test('title bar actions cannot go forward or reload during a pending load', () => {
  const { page, calls, win } = fixture();
  const site = { data: { address: page.getURL() }, label: () => 'My courses' };
  const enabled = state(page, site);
  assert.equal(enabled.name, 'My courses');
  for (const action of ['back', 'forward', 'reload', 'other']) {
    navigate(page, action, enabled);
  }
  assert.deepEqual(calls.slice(2), ['back', 'forward', 'reload']);
  Object.assign(page, { isLoadingMainFrame: () => true });
  const loading = state(page, site);
  navigate(page, 'forward', loading);
  navigate(page, 'reload', loading);
  assert.deepEqual(calls.slice(2), ['back', 'forward', 'reload']);
  viewActions()[2].click(null, win);
  assert.equal(page.zoomLevel, 1);
  Object.assign(page, { getURL: () => 'https://login.example.org/' });
  assert.equal(state(page, site).name, 'login.example.org');
});

test('search and what is due wait until someone has signed in', () => {
  const { page } = fixture();
  const signedIn = (data) =>
    state(page, { data: { address: page.getURL(), ...data }, label: () => 'My courses' }).signedIn;
  assert.equal(signedIn({}), false);
  assert.equal(signedIn({ id: 'company' }), true);
  assert.equal(signedIn({ id: 'company', signedOut: true }), false);
});

test('Ctrl K or Cmd K works from either focus target and F6 reaches the bar', () => {
  for (const mac of [false, true]) {
    const { win, bar, page, calls } = fixture();
    shortcuts(win, () => calls.push('find'), mac);
    const event = { preventDefault() {} };
    const input = { type: 'keyDown', key: 'K', meta: mac, control: !mac };
    for (const target of [page, bar]) {
      target.emit('before-input-event', event, input);
      target.emit('before-input-event', event, { ...input, shift: true });
      target.emit('before-input-event', event, { ...input, meta: !mac, control: mac });
    }
    page.emit('before-input-event', event, { type: 'keyDown', key: 'F6' });
    assert.deepEqual(calls.slice(2), ['find', 'find', 'bar', 'focus-site']);
  }
});

test('only a live local main frame in its own window can use a preload', () => {
  const url = new URL('../chrome/bar.html', import.meta.url);
  const file = fileURLToPath(url);
  const frame = { url: url.href };
  const sender = { isDestroyed: () => false, mainFrame: frame };
  const event = { sender, senderFrame: frame };
  assert.ok(fromPage(event, sender, file));
  assert.ok(!fromPage({ ...event, sender: { ...sender } }, sender, file));
  assert.ok(!fromPage({ ...event, senderFrame: { ...frame } }, sender, file));
  assert.ok(!fromPage({ ...event, senderFrame: null }, sender, file));
  frame.url += '?other';
  assert.ok(!fromPage(event, sender, file));
  frame.url = url.href;
  sender.isDestroyed = () => true;
  assert.ok(!fromPage(event, sender, file));
});

test('the local page denies navigation, redirects and window creation', () => {
  let count = 0;
  const page = Object.assign(new EventEmitter(), { setWindowOpenHandler: (handler) => handler() });
  page.setWindowOpenHandler = (handler) => assert.deepEqual(handler(), { action: 'deny' });
  lockPage(page);
  for (const name of ['will-navigate', 'will-redirect']) {
    page.emit(name, { preventDefault: () => count++ });
  }
  assert.equal(count, 2);
});

test('only unfinished accessible courses due before tomorrow light the calendar', () => {
  const now = Date.UTC(2026, 11, 29, 12);
  const id = 'a0cbf79d-7452-4ac8-80b9-ae65306fa63e';
  const row = { course: { id }, enrolmentId: id, state: 'not_started', available: true, dueAt: '' };
  const data = { id, rows: [row] };
  for (const hours of [-72, 0, 11, 12, 24]) {
    row.dueAt = new Date(now + hours * 3600000).toISOString();
    assert.equal(due(data, now), hours < 12);
  }
  row.dueAt = new Date(now).toISOString();
  for (const override of [
    { state: 'completed' },
    { available: false },
    { endsAt: row.dueAt },
    { dueAt: null },
  ]) {
    assert.equal(due({ ...data, rows: [{ ...row, ...override }] }, now), false);
  }
  assert.equal(due({ ...data, signedOut: true }, now), false);
});

test('native controls, saved dimensions and first-open resources follow the build', () => {
  assert.equal(titleBar(48, 'win32').titleBarOverlay.height, 48);
  assert.equal(titleBar(48, 'darwin').titleBarStyle, 'hiddenInset');
  const size = { width: 900, height: 560 };
  assert.deepEqual(restore({ size }).size, size);
  assert.equal(restore({ size: { width: -1, height: 560 } }).size, undefined);
  assert.equal(name, 'Your LMS');
  assert.equal(icon, 'packaging/icon.png');
  const html = readFileSync(new URL('../waiting.html', import.meta.url), 'utf8');
  assert.match(html, /Open this app from your LMS/);
  assert.match(html, /Go to Settings, Desktop app, and press Open the app\./);
  assert.doesNotMatch(html, /<(button|input|form|script|a)\b/);
});
