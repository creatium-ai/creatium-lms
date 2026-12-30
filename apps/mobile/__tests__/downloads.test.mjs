import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { URL } from 'node:url';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import * as tabNavigation from '../src/tabNavigation.ts';

const origin = 'https://learn.example';
const site = { address: origin + '/harbor' };

// Run the real popup handlers and tab rendering with native views replaced by plain objects.
function load(name, modules) {
  const source = readFileSync(new URL('../src/' + name + '.tsx', import.meta.url), 'utf8');
  const compilerOptions = { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX };
  const { outputText } = ts.transpileModule(source, { compilerOptions });
  const exports = {};
  runInNewContext(outputText, { exports, require: (id) => modules[id] ?? {} });
  return exports;
}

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
    './tokens': { styles: {} },
    './switch': { switchPlace: () => undefined },
    './usePage': {
      usePage: () => ({ guard: { origin } }),
      useHistory: () => ({}),
      useLoadLimit: () => {},
    },
    'react-native-webview': { WebView: 'WebView' },
  };
  modules['./Tab'] = load('Tab', modules);
  const { Learner } = load('Learner', modules);
  return () => Learner({ site }).props.children;
}

function webView({ type, props }) {
  if (type === 'WebView') {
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
  press('lms-window:aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
  press('lms-window:bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
  assert.deepEqual(requests, [file, file]);
});
