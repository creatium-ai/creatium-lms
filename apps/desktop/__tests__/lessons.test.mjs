import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { handleNewWindows } from '../lessons.mjs';

const origin = 'https://learn.example';
const course = origin + '/learner-api/me/courses/one';
const start = origin + '/lti/start';
const tool = 'https://tool.example';
const form = { referrer: { url: origin + '/' }, postBody: { data: [] } };

function windowStub() {
  const win = Object.assign(new EventEmitter(), {
    open: undefined,
    loaded: undefined,
    title: undefined,
    focused: false,
    prompted: undefined,
    webContents: Object.assign(new EventEmitter(), {
      session: {},
      getURL: () => origin + '/lesson',
      setWindowOpenHandler: (handler) => (win.open = handler),
      loadURL: async (url) => (win.loaded = url),
    }),
    setTitle: (title) => (win.title = title),
    focus: () => (win.focused = true),
    isDestroyed: () => false,
  });
  handleNewWindows(win, origin, (url) => (win.prompted = url));
  return win;
}

test('lesson forms open in a sandbox with the course session', () => {
  const win = windowStub();
  for (const url of [start, course + '/open?lms=demo', course + '/items/two/open']) {
    const result = win.open({ ...form, url });
    assert.equal(result.action, 'allow');
    const prefs = result.overrideBrowserWindowOptions.webPreferences;
    assert.equal(prefs.session, win.webContents.session);
    assert.equal(prefs.sandbox, true);
    assert.equal(prefs.contextIsolation, true);
    assert.equal(prefs.nodeIntegration, false);
    assert.equal(prefs.webviewTag, false);
    assert.equal(prefs.preload, undefined);
  }
  assert.equal(win.loaded, undefined);
  assert.equal(win.prompted, undefined);
});

test('ordinary links and other forms still use the course window or browser prompt', () => {
  const win = windowStub();
  for (const details of [
    { url: start },
    { url: course + '/open', postBody: null },
    { ...form, url: start, referrer: { url: tool } },
    { ...form, url: origin + '/other/lti/start' },
    { ...form, url: course + '/items/open' },
    { ...form, url: course + '/items/two/open/more' },
    { ...form, url: course + '/launch' },
    { ...form, url: origin + '/open' },
  ]) {
    assert.equal(win.open(details).action, 'deny');
    assert.equal(win.loaded, details.url);
  }
  const url = tool + '/lti/start';
  assert.equal(win.open({ ...form, url }).action, 'deny');
  assert.equal(win.prompted, url);
  win.webContents.getURL = () => tool;
  assert.equal(win.open({ ...form, url: start }).action, 'deny');
  assert.equal(win.loaded, origin + '/open');
});

test('the child follows the tool and LMS and returns focus to the lesson on close', () => {
  const win = windowStub();
  const child = windowStub();
  win.webContents.emit('did-create-window', child);
  assert.equal(child.open({ ...form, url: start }).action, 'deny');
  function allowed(event, url) {
    let prevented = false;
    child.webContents.emit(event, {
      url,
      isMainFrame: true,
      preventDefault: () => (prevented = true),
    });
    return !prevented;
  }
  assert.equal(allowed('will-redirect', 'http://localhost/tool'), false);
  assert.equal(allowed('will-redirect', tool + '/login'), true);
  assert.equal(allowed('will-navigate', origin + '/lti/auth'), true);
  assert.equal(allowed('will-navigate', tool + '/play'), true);
  assert.equal(allowed('will-redirect', 'https://other.example/'), true);
  assert.equal(allowed('will-navigate', 'https://next.example/'), true);
  assert.equal(allowed('will-navigate', 'lesson:play'), false);
  child.webContents.emit('did-navigate', {}, tool + '/play');
  assert.equal(child.title, 'tool.example');
  child.webContents.emit('did-navigate', {}, origin + ':8443/play');
  assert.equal(child.title, 'learn.example:8443');
  let prevented = false;
  child.emit('page-title-updated', { preventDefault: () => (prevented = true) });
  assert.ok(prevented);
  assert.equal(allowed('will-navigate', 'file:///lesson'), false);
  child.emit('closed');
  assert.equal(win.focused, true);
});

test('a local HTTP form cannot start a lesson window', () => {
  const win = windowStub();
  const local = 'http://localhost';
  win.webContents.getURL = () => local + '/lesson';
  handleNewWindows(win, local, () => {});
  const details = { ...form, referrer: { url: local + '/' }, url: local + '/lti/start' };
  assert.equal(win.open(details).action, 'deny');
  assert.equal(win.loaded, undefined);
});
