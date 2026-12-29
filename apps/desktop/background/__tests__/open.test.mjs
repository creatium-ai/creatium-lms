import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { openSaved } from '../open.mjs';
import { signOut } from '../planner.mjs';

const origin = 'https://learn.example';
const address = origin + '/one';
const first = '65a86b38-2a1a-451d-988b-0ea7431f39e0';
const second = '92e82ca8-98d9-435e-a496-4d0bd7e45bf0';
const course = '/courses/' + first;

function setup() {
  const state = { cookie: first, page: first, opened: [], warnings: 0 };
  const page = Object.assign(new EventEmitter(), {
    mainFrame: {},
    getURL: () => address,
    isLoadingMainFrame: () => false,
    executeJavaScriptInIsolatedWorld: async (world) => {
      assert.equal(world, 1001);
      return state.page;
    },
  });
  const win = {
    webContents: page,
    isDestroyed: () => false,
    loadURL: async (url, options) => {
      state.headers = options.extraHeaders;
      state.opened.push(url);
    },
  };
  const cookies = {
    get: async ({ name }) => {
      assert.equal(name, 'lms_company');
      return state.cookie ? [{ value: state.cookie }] : [];
    },
  };
  const site = { data: { address, id: first }, session: { cookies }, window: win };
  const sites = new Map([[address, site]]);
  const actions = {
    connect: async () => null,
    warn: () => state.warnings++,
  };
  const open = (route, company) => openSaved(sites, site, route, actions, company);
  return { state, site, sites, page, win, actions, open };
}

test('saved links stay with the original company when reminders move to another one', async () => {
  const { state, site, open } = setup();
  signOut(site.data);
  site.data.id = state.cookie = state.page = second;
  for (const route of ['/learner', '/courses', course, course + '/items/' + second]) {
    assert.equal(await open(route), true);
  }
  assert.equal(state.warnings, 4);
  assert.deepEqual(state.opened, []);
  await open(course, second);
  assert.deepEqual(state.opened, [origin + course]);
  assert.equal(state.headers, 'x-lms-page-company: ' + second + '\r\n');
  state.cookie = state.page = first;
  await open('/learner');
  assert.deepEqual(state.opened, [origin + course, origin + '/learner']);
});

test('a reminder needs both the page and the session to match its company', async () => {
  for (const [page, cookie] of [
    [first, second],
    [second, first],
    [null, first],
    [first, null],
  ]) {
    const { state, open } = setup();
    Object.assign(state, { page, cookie });
    await open(course, first);
    assert.equal(state.warnings, 1);
    assert.deepEqual(state.opened, []);
  }
});

test('a saved link asks for sign-in before the first company is known', async () => {
  const { site, state, open, actions } = setup();
  delete site.data.id;
  state.cookie = state.page = null;
  const messages = [];
  actions.warn = (message) => messages.push(message);
  assert.equal(await open('/learner'), true);
  assert.deepEqual(messages, ['Sign in to your LMS first.']);
  assert.deepEqual(state.opened, []);
});

test('a closed site needs a known company before opening a saved destination', async () => {
  const { site, state, open, actions } = setup();
  delete site.window;
  actions.connect = () => assert.fail('The saved home should stay closed');
  state.cookie = second;
  await open(course);
  delete site.data.id;
  await open('/learner');
  assert.equal(state.warnings, 2);
});

test('the company is checked again after reopening the window for a reminder', async () => {
  const { site, win, state, open, actions } = setup();
  delete site.window;
  actions.connect = async () => {
    site.window = win;
    site.data.id = state.cookie = state.page = second;
  };
  await open(course, first);
  assert.equal(state.warnings, 1);
  assert.deepEqual(state.opened, []);
});

test('removing an address during the check cancels the pending destination', async () => {
  const { state, page, sites, open } = setup();
  page.executeJavaScriptInIsolatedWorld = async () => {
    sites.clear();
    return first;
  };
  assert.equal(await open(course), false);
  assert.deepEqual(state.opened, []);
});

test('a course redirect to the LMS switcher stops with one warning', async () => {
  const { win, page, state, open } = setup();
  let canceled = false;
  win.loadURL = async () => {
    page.emit('will-redirect', {
      isMainFrame: true,
      url: origin + '/account/lms/open?address=two&course=' + first,
      preventDefault: () => {
        canceled = true;
      },
    });
    throw new Error('Navigation stopped');
  };
  assert.equal(await open(course), true);
  assert.equal(canceled, true);
  assert.equal(state.warnings, 1);
  assert.equal(page.listenerCount('will-redirect'), 0);
});

test('the loaded course cannot switch companies automatically and My LMSs still works', async () => {
  const { page, state, open } = setup();
  await open(course);
  page.getURL = () => origin + course;
  const navigate = (query) =>
    page.emit('will-navigate', {
      url: origin + '/account/lms/open?' + query,
      isMainFrame: true,
      preventDefault: () => state.opened.push('stopped'),
    });
  navigate('address=two&course=' + first);
  navigate('id=' + second);
  assert.deepEqual(state.opened, [origin + course, 'stopped']);
  assert.equal(state.warnings, 1);
  page.emit('did-navigate');
  assert.equal(page.listenerCount('will-navigate'), 0);
});

test('a reminder without a company cookie checks the server before navigating', async () => {
  for (const closed of [true, false]) {
    const { state, site, win, page, open, actions } = setup();
    state.cookie = null;
    if (closed) {
      delete site.window;
      actions.connect = async () => {
        site.window = win;
      };
    }
    Object.assign(page, { isDestroyed: () => false });
    page.executeJavaScriptInIsolatedWorld = async (_, [script]) =>
      runInNewContext(script.code, {
        location: { origin },
        localStorage: { getItem: () => first },
        AbortSignal: globalThis.AbortSignal,
        fetch: async (url) => {
          assert.equal(url, '/learner-api/me/courses?lms=' + first);
          state.checked = true;
          return { ok: true, json: async () => ({ items: [] }) };
        },
      });
    await open(course, first);
    assert.equal(state.checked, true);
    assert.deepEqual(state.opened, [origin + course]);
  }
});
