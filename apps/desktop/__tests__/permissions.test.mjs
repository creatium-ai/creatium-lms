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
  const page = new EventEmitter();
  page.mainFrame = { origin, url: lesson, frames: [] };
  page.isDestroyed = () => false;
  page.session = {
    setPermissionCheckHandler: (handler) => (page.check = handler),
    setPermissionRequestHandler: (handler) => (page.request = handler),
  };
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
  const frame = { origin: 'https://coach.example', url: 'https://coach.example/play' };
  const details = {
    ...audio,
    isMainFrame: false,
    requestingUrl: frame.url,
    securityOrigin: frame.origin,
  };
  page.mainFrame.frames.push(frame);
  page.executeJavaScriptInIsolatedWorld = async () => false;
  assert.equal(await request(details), false);
  assert.equal(questions.length, 0);
  page.executeJavaScriptInIsolatedWorld = async () => true;
  assert.equal(await request(details), true);
  assert.ok(check('audio', details));
  assert.equal(check('audio', { ...details, embeddingOrigin: 'https://other.example' }), false);
  page.mainFrame.frames.push({ ...frame });
  assert.equal(check('audio', details), false);
  page.mainFrame.frames = [];
  assert.equal(await request(details), false);
  assert.equal(check('audio', details), false);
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
  const document = new EventEmitter();
  document.addEventListener = document.on;
  document.removeEventListener = document.off;
  document.fullscreenElement = {};
  let exits = 0;
  document.exitFullscreen = async () => {
    exits++;
  };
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
