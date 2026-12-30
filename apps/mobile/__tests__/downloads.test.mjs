import assert from 'node:assert/strict';
import test from 'node:test';
import { load } from './render.mjs';
import * as visibility from '../src/visibility.ts';
import * as tabNavigation from '../src/tabNavigation.ts';

const origin = 'https://learn.example';
const site = { address: origin + '/harbor' };
const first = 'lms-window:aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const second = 'lms-window:bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const nativeView = 'WebView';

function learner() {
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
    'react-native': { Platform: { OS: 'ios' } },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    './tabNavigation': tabNavigation,
    './visibility': visibility,
    './tokens': { styles: {} },
    './switch': { switchPlace: () => undefined },
    './usePage': {
      usePage: () => ({ guard: { origin } }),
      useHistory: () => ({}),
      useLoadLimit: () => {},
    },
    'react-native-webview': { WebView: nativeView },
  };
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

test('two presses on the same file send two requests to child WebViews', () => {
  const render = learner();
  const file = origin + '/media/notes.pdf?v=2#page=1';
  const pending = new Map();
  const requests = [];
  function press(token) {
    pending.set(token, file);
    const [page] = render();
    webView(page).onOpenWindow({ nativeEvent: { targetUrl: token } });
    const [, children] = render();
    for (const child of children) {
      const view = webView(child);
      const url = pending.get(view.source.uri);
      if (url && view.onShouldStartLoadWithRequest({ url, isTopFrame: true })) {
        requests.push(url);
        pending.delete(view.source.uri);
      }
    }
  }
  press(first);
  press(second);
  assert.deepEqual(requests, [file, file]);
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
