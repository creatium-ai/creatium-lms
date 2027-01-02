import assert from 'node:assert/strict';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import * as company from '../src/company.ts';
import { downloads } from './android.mjs';
import { load } from './render.mjs';
import * as visibility from '../src/visibility.ts';
import * as tabNavigation from '../src/tabNavigation.ts';

const origin = 'https://learn.example';
const site = { address: origin + '/harbor' };
const first = 'lms-window:aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const second = 'lms-window:bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const nativeView = 'WebView';

const android = 'android';

function learner(view, os = android, page) {
  let tabs = [];
  function useState(initial) {
    if (Array.isArray(initial)) {
      return [tabs, (update) => (tabs = update(tabs))];
    }
    return [typeof initial === 'function' ? initial() : initial];
  }
  const jsx = (type, props) => ({ type, props });
  const modules = {
    react: { useState },
    'react-native': { Platform: { OS: os } },
    './company': company,
    'react/jsx-runtime': { jsx, jsxs: jsx },
    './tabNavigation': tabNavigation,
    './visibility': visibility,
    './tokens': { styles: {} },
    './switch': { switchPlace: () => undefined },
    './usePage': {
      usePage: () => ({ guard: { origin }, view, loaded() {}, ...page }),
      useHistory: () => ({}),
      useLoadLimit: () => {},
    },
    'react-native-webview': { WebView: nativeView },
  };
  modules['./webView'] = load('webView.ts', modules);
  modules['./Tab'] = load('Tab.tsx', modules);
  const { Learner } = load('Learner.tsx', modules);
  return (under = false) => Learner({ site, under }).props.children;
}

function webView({ type, props }) {
  if (type === nativeView) {
    return props;
  }
  if (typeof type === 'function') {
    return webView(type(props));
  }
  return [props.children]
    .flat()
    .filter((child) => child?.props)
    .map(webView)
    .find(Boolean);
}

test('the main Android WebView forwards replies and holds only top-level sign-out', (t) => {
  assert.equal(webView(learner()()[0]).onMessage, undefined);
  const alerts = { answer: t.mock.fn(), intercept: t.mock.fn(() => true) };
  const guard = { origin, visit: () => 'inside' };
  const page = webView(
    learner(undefined, android, {
      alerts,
      guard,
      headerAnswer: () => false,
      answer: () => false,
    })()[0],
  );
  const mainDocumentURL = origin + '/admin';
  const url = origin + '/auth/sign-out';
  const nativeEvent = { data: 'test', url: origin, isTopFrame: true };
  page.onMessage({ nativeEvent });
  assert.equal(alerts.answer.mock.calls[0].arguments[0], nativeEvent);
  const visit = (isTopFrame) =>
    page.onShouldStartLoadWithRequest({ url, mainDocumentURL, isTopFrame });
  assert.equal(visit(false), true);
  assert.equal(visit(true), false);
  assert.equal(alerts.intercept.mock.callCount(), 1);
  assert.deepEqual([...alerts.intercept.mock.calls[0].arguments], [url, mainDocumentURL]);
});

test('two presses on the same file reach the Android download handler', async () => {
  const render = learner();
  const file = origin + '/media/notes.pdf?v=2#page=1';
  const requests = await downloads(file, (targetUrl) => {
    const [page] = render();
    webView(page).onOpenWindow({ nativeEvent: { targetUrl } });
    const [, children] = render();
    const view = webView(children.at(-1));
    assert.equal(view.onShouldStartLoadWithRequest({ url: file, isTopFrame: true }), true);
    return view.source;
  });
  assert.deepEqual(requests, [file, file]);
});

function handlers(os, at = origin) {
  const listeners = {};
  const document = {
    addEventListener(name, callback, capture) {
      assert.equal(capture, true);
      listeners[name] = callback;
    },
  };
  const injectJavaScript = (script) =>
    runInNewContext(script, { document, location: { origin: at } });
  const [page] = learner({ current: { injectJavaScript } }, os)();
  webView(page).onLoad({ nativeEvent: { url: at + '/learner' } });
  return listeners;
}

test('learner and admin sign-out posts keep the saved learner address on both platforms', () => {
  const action = origin + '/auth/sign-out';
  for (const os of ['ios', android]) {
    const { formdata } = handlers(os);
    for (const value of [undefined, '/learner']) {
      const key = 'returnTo';
      const formData = new Map([[key, value]]);
      const target = { action, method: 'post' };
      formdata({ target, formData });
      assert.equal(formData.get(key), '/harbor/learner');
      formData.clear();
      formdata({ target: { ...target, action: origin + '/auth/sign-in' }, formData });
      assert.equal(formData.size, 0);
    }
    assert.deepEqual(handlers(os, 'https://login.example'), {});
  }
});

test('Android stops the export before the web handler can claim it started', (t) => {
  const { click } = handlers(android);
  const status = { matches: (selector) => selector === '[role="status"][aria-label="Download"]' };
  const button = { nextElementSibling: status, textContent: 'Download my data' };
  const target = { closest: (selector) => selector === 'button' && button };
  const stop = t.mock.fn();
  click({ target, preventDefault: stop, stopImmediatePropagation: stop });
  assert.equal(stop.mock.callCount(), 2);
  assert.equal(
    status.textContent,
    'This download is not available in the app. Open it in your browser.',
  );
  button.nextElementSibling = null;
  click({ target, preventDefault: assert.fail, stopImmediatePropagation: assert.fail });
  assert.equal(handlers('ios').click, undefined);
});

function covered({ props }, hidden) {
  assert.equal(props.accessibilityElementsHidden, hidden);
  assert.equal(props.importantForAccessibility, hidden ? 'no-hide-descendants' : 'auto');
}

test('Switch LMS hides the learner until it closes', () => {
  const render = learner();
  covered(render()[0], false);
  covered(render(true)[0], true);
  covered(render()[0], false);
});

test('only the top tab is accessible until it closes', () => {
  const render = learner();
  const open = (targetUrl) => webView(render()[0]).onOpenWindow({ nativeEvent: { targetUrl } });
  open(first);
  open(second);
  const [page, [lower, upper]] = render();
  covered(page, true);
  covered(lower.type(lower.props), true);
  covered(upper.type(upper.props), false);
  upper.props.close();
  const [, [remaining]] = render();
  covered(remaining.type(remaining.props), false);
  remaining.props.close();
  covered(render()[0], false);
});
