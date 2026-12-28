import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { newSite, openStore } from '../background/store.mjs';
import { deviceQuestion, lessonPermissions, saveAnswer } from '../permissions.mjs';

const origin = 'https://learn.example';
const lesson = origin + '/course';
const audio = {
  isMainFrame: true,
  requestingUrl: lesson,
  securityOrigin: origin,
  mediaTypes: ['audio'],
};
const video = { ...audio, mediaTypes: ['video'] };

function setup(site = newSite(lesson), options = {}) {
  const page = Object.assign(new EventEmitter(), {
    mainFrame: { origin, url: lesson, framesInSubtree: [] },
    isDestroyed: () => false,
    focusedFrame: undefined,
    executeJavaScriptInIsolatedWorld: undefined,
    request: undefined,
    check: undefined,
    session: {
      setPermissionCheckHandler: (handler) => (page.check = handler),
      setPermissionRequestHandler: (handler) => (page.request = handler),
    },
  });
  const questions = [];
  lessonPermissions(page, site, {
    ask: async (question) => {
      questions.push(question);
      return { response: question.message.includes('microphone') ? 1 : 0 };
    },
    system: async () => true,
    granted: () => true,
    commit: () => {},
    ...options,
  });
  /** @param {object} [sender] */
  const request = (details = audio, permission = 'media', sender = page) =>
    new Promise((resolve) => page.request(sender, permission, resolve, details));
  const check = (mediaType, details = audio) =>
    page.check(page, 'media', details.securityOrigin, { ...details, mediaType });
  return { site, page, questions, request, check };
}

test('the saved address keeps each answer across restarts and concurrent requests', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'lms-devices-'));
  t.after(() => rmSync(dir, { recursive: true }));
  const file = join(dir, 'settings.json');
  const store = openStore(file);
  const site = newSite(lesson);
  store.data.sites.push(site, newSite(origin + '/two'));
  const first = setup(site, store);
  assert.equal(first.check('audio'), false);
  assert.deepEqual(await Promise.all([first.request(), first.request()]), [true, true]);
  assert.equal(await first.request(video), false);
  assert.deepEqual(
    first.questions.map((q) => q.detail),
    [lesson, lesson],
  );
  assert.deepEqual(first.questions[0].buttons, ["Don't allow", 'Allow']);
  const [saved, other] = openStore(file).data.sites;
  const reopened = setup(saved);
  assert.ok(reopened.check('audio'));
  assert.equal(reopened.check('video'), false);
  assert.equal(await reopened.request({ ...audio, mediaTypes: ['audio', 'video'] }), false);
  assert.equal(reopened.questions.length, 0);
  assert.equal(setup(other).check('audio'), false);
});

test('a combined request needs both answers and keeps the separate choices', async () => {
  const { request, questions, check } = setup();
  assert.equal(await request({ ...audio, mediaTypes: ['audio', 'video'] }), false);
  assert.equal(questions.length, 2);
  assert.equal(check('audio'), true);
  assert.equal(check('video'), false);
});

test('Settings can allow, block, cancel or ask again for one device', async () => {
  const { site, request, check, questions } = setup();
  const edit = (answer) => saveAnswer(site, 'camera', answer, () => {});
  assert.throws(() => deviceQuestion(lesson, 'other', true));
  edit(1);
  edit(3);
  assert.equal(await request(video), true);
  edit(0);
  assert.equal(check('video'), false);
  assert.equal(await request(video), false);
  edit(2);
  assert.equal(questions.length, 0);
  assert.equal(await request(video), false);
  assert.equal(questions.length, 1);
});

test('system access is required even when the LMS has permission', async () => {
  const calls = [];
  const { request, check } = setup(undefined, {
    system: (device) => {
      calls.push(device);
      return false;
    },
    granted: () => false,
  });
  assert.equal(await request(), false);
  assert.equal(check('audio'), false);
  assert.equal(await request(video), false);
  assert.deepEqual(calls, ['microphone']);
});

test('other permissions, windows and hosted sign-in stay separate', async () => {
  const { request, page, questions } = setup();
  for (const permission of [
    'notifications',
    'display-capture',
    'automatic-fullscreen',
    'geolocation',
  ]) {
    assert.equal(await request(audio, permission), false);
  }
  for (const mediaTypes of [undefined, [], ['audio', 'unknown']]) {
    assert.equal(await request({ ...audio, mediaTypes }), false);
  }
  assert.equal(await request(audio, 'media', {}), false);
  assert.equal(await request({ ...audio, securityOrigin: 'https://other.example' }), false);
  page.mainFrame.origin = 'https://accounts.example';
  assert.equal(await request(), false);
  assert.equal(questions.length, 0);
});

test('a lesson frame needs a current delegation for the requested device', async () => {
  const { request, page, questions, check } = setup();
  const frame = {
    parent: page.mainFrame,
    origin: 'https://coach.example',
    url: 'https://coach.example/play',
  };
  const details = {
    ...audio,
    isMainFrame: false,
    requestingUrl: frame.url,
    securityOrigin: frame.origin,
  };
  page.mainFrame.framesInSubtree.push(frame);
  page.executeJavaScriptInIsolatedWorld = async () => false;
  assert.equal(await request(details), false);
  assert.equal(questions.length, 0);
  page.executeJavaScriptInIsolatedWorld = async () => true;
  assert.equal(await request(details), true);
  assert.ok(check('audio', details));
  assert.equal(check('audio', { ...details, embeddingOrigin: 'https://other.example' }), false);
  page.mainFrame.framesInSubtree.push({ ...frame });
  assert.equal(check('audio', details), false);
  page.mainFrame.framesInSubtree = [];
  assert.equal(await request(details), false);
  assert.equal(check('audio', details), false);
});

test('embedded lessons ask by origin and never inherit LMS or other lesson answers', async () => {
  const { request, page, questions, site, check } = setup();
  assert.ok(await request());
  page.executeJavaScriptInIsolatedWorld = async () => true;
  for (const origin of [tool, otherTool]) {
    const frame = { parent: page.mainFrame, origin, url: origin + '/play' };
    page.mainFrame.framesInSubtree = [frame];
    const details = {
      ...audio,
      isMainFrame: false,
      requestingUrl: frame.url,
      securityOrigin: origin,
    };
    assert.ok(await request(details));
    assert.equal(questions.at(-1).detail, origin);
    assert.ok(check('audio', details));
    saveAnswer(site, 'microphone', 0, () => {}, origin);
    assert.equal(check('audio', details), false);
    assert.equal(await request(details), false);
    assert.ok(check('audio'));
  }
  assert.deepEqual(
    questions.map((q) => q.detail),
    [lesson, tool, otherTool],
  );
});

test('leaving while the question is open discards the answer', async () => {
  const { request, site, page } = setup(undefined, {
    ask: async () => {
      page.mainFrame.origin = 'https://accounts.example';
      return { response: 1 };
    },
  });
  assert.equal(await request(), false);
  assert.equal(site.devices, undefined);
});

test('one click allows one full screen request in that window and Escape exits', async (t) => {
  let now = 10000;
  t.mock.method(Date, 'now', () => now);
  const { request, page } = setup();
  const full = () => request(audio, 'fullscreen');
  const click = () => page.emit('before-mouse-event', {}, { type: 'mouseUp', button: 'left' });
  assert.equal(await full(), false);
  click();
  page.emit('blur');
  assert.equal(await full(), false);
  click();
  now += 2000;
  assert.equal(await full(), false);
  click();
  assert.equal(await full(), true);
  assert.equal(await full(), false);
  let code;
  page.executeJavaScriptInIsolatedWorld = async (_id, scripts) => (code = scripts[0].code);
  page.emit('before-input-event', {}, { type: 'keyDown', key: 'Escape' });
  assert.match(code, /exitFullscreen/);
});

test('Escape in the focused lesson frame exits full screen and stops listening', () => {
  const { page } = setup();
  let exits = 0;
  const document = Object.assign(new EventEmitter(), {
    addEventListener: EventEmitter.prototype.on,
    removeEventListener: EventEmitter.prototype.off,
    fullscreenElement: {},
    exitFullscreen: async () => {
      exits++;
    },
  });
  page.focusedFrame = { executeJavaScript: async (code) => runInNewContext(code, { document }) };
  page.emit('enter-html-full-screen');
  document.emit('fullscreenchange');
  document.emit('keydown', { key: 'Enter' });
  assert.equal(exits, 0);
  document.emit('keydown', { key: 'Escape' });
  assert.equal(exits, 1);
  document.fullscreenElement = null;
  document.emit('fullscreenchange');
  assert.equal(document.listenerCount('keydown'), 0);
  assert.equal(document.listenerCount('fullscreenchange'), 0);
});

test('keyboard activation needs full screen permission at every level', async () => {
  const { page, request } = setup();
  const player = { parent: page.mainFrame, origin, url: origin + '/player' };
  const content = { parent: player, origin, url: origin + '/content' };
  page.mainFrame.framesInSubtree = [page.mainFrame, player, content];
  const details = { ...audio, isMainFrame: false, requestingUrl: content.url };
  const full = (key) => {
    page.emit('before-input-event', {}, { type: 'keyDown', key });
    return request(details, 'fullscreen');
  };
  page.executeJavaScriptInIsolatedWorld = async () => false;
  player.executeJavaScript = async () => true;
  assert.equal(await full('Enter'), false);
  page.executeJavaScriptInIsolatedWorld = async () => true;
  player.executeJavaScript = async () => false;
  assert.equal(await full('Enter'), false);
  player.executeJavaScript = async () => true;
  assert.equal(await full('Tab'), false);
  assert.equal(await full('Enter'), true);
  assert.equal(await request(details, 'fullscreen'), false);
  assert.equal(await full(' '), true);
  content.parent = null;
  assert.equal(await full('Enter'), false);
});

const tool = 'https://tool.example';
const otherTool = 'https://other.example';

function openTool({ page, request }, host = tool, redirect) {
  const child = Object.assign(new EventEmitter(), {
    isDestroyed: () => false,
    mainFrame: undefined,
  });
  page.emit('did-create-window', { webContents: child });
  function visit(address) {
    child.mainFrame = { origin: address, url: address + '/play' };
    child.emit('did-navigate', {}, child.mainFrame.url);
  }
  if (redirect) {
    child.emit('will-redirect', { isMainFrame: true, url: redirect });
  }
  visit(host);
  const details = () => ({
    ...audio,
    requestingUrl: child.mainFrame.url,
    securityOrigin: child.mainFrame.origin,
  });
  return {
    visit,
    ask: (overrides) => request({ ...details(), ...overrides }, 'media', child),
    check: () =>
      page.check(child, 'media', child.mainFrame.origin, { ...details(), mediaType: 'audio' }),
  };
}

test('only the first tool in each lesson window can ask for devices', async () => {
  const lms = setup();
  const first = openTool(lms);
  assert.equal(first.check(), false);
  assert.equal(await first.ask(), true);
  assert.equal(first.check(), true);
  assert.equal(lms.check('audio'), false);
  assert.equal(await first.ask({ mediaTypes: ['video'] }), false);
  assert.equal(lms.questions.length, 2);
  assert.equal(lms.questions[0].detail, tool);
  assert.equal(lms.questions[0].defaultId, 0);
  assert.equal(lms.questions[0].cancelId, 0);
  first.visit(otherTool);
  assert.equal(await first.ask(), false);
  assert.equal(first.check(), false);
  assert.equal(lms.questions.length, 2);
  assert.equal(await openTool(lms, otherTool).ask(), true);
  assert.equal(lms.questions.at(-1).detail, otherTool);
  assert.equal(await first.ask(), false);
  first.visit(tool);
  assert.equal(first.check(), true);
});

test('tool answers persist separately for each saved address and device', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'lms-tools-'));
  t.after(() => rmSync(dir, { recursive: true }));
  const file = join(dir, 'settings.json');
  const store = openStore(file);
  const site = newSite(lesson);
  store.data.sites.push(site, newSite(origin + '/two'));
  const first = openTool(setup(site, store));
  assert.equal(await first.ask(), true);
  assert.equal(await first.ask({ mediaTypes: ['video'] }), false);
  const [saved, other] = openStore(file).data.sites;
  const reopened = setup(saved);
  const next = openTool(reopened);
  assert.equal(await next.ask(), true);
  assert.equal(await next.ask({ mediaTypes: ['video'] }), false);
  assert.deepEqual(reopened.questions, []);
  assert.equal(openTool(setup(other)).check(), false);
});

test('a missing answer or a change of tool leaves access off', async () => {
  const missing = openTool(setup(undefined, { ask: async () => ({}) }));
  assert.equal(await missing.ask(), false);
  assert.equal(missing.check(), false);
  const lms = setup(undefined, {
    ask: async () => {
      child.visit(otherTool);
      return { response: 1 };
    },
  });
  const child = openTool(lms);
  assert.equal(await child.ask(), false);
  child.visit(tool);
  assert.equal(child.check(), false);
});

test('a later redirect does not change which tool can ask', async () => {
  const lms = setup();
  const child = openTool(lms, otherTool, tool);
  assert.equal(await child.ask(), false);
  assert.deepEqual(lms.questions, []);
  child.visit(tool);
  assert.equal(await child.ask(), true);
  assert.equal(lms.questions[0].detail, tool);
});
