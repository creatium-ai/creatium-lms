import assert from 'node:assert/strict';
import test from 'node:test';
import * as address from '../src/address.ts';
import * as company from '../src/company.ts';
import * as navigation from '../src/navigation.ts';
import * as saved from '../src/saved.ts';
import * as placement from '../src/switch.ts';
import * as visibility from '../src/visibility.ts';
import { load } from './render.mjs';

const jsx = (type, props) => ({ type, props });
const button = 'Button';
const pressable = 'Pressable';
const webView = 'WebView';
const page = { shown: 'https://learn.example/learner', title: 'Home', guard: {} };
const site = { address: 'https://learn.example/bay' };

function modulesFor(screen) {
  const modules = {
    react: {
      useState: (value) => [value],
      useEffect() {},
      useRef: (current) => ({ current }),
      createContext: (current) => ({ current }),
      useContext: ({ current }) => current,
    },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': {
      StyleSheet: { create: (styles) => styles },
      useWindowDimensions: () => ({ width: 320, height: 600 }),
      Pressable: pressable,
      Platform: { OS: 'ios' },
    },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, right: 0 }) },
    'react-native-webview': { WebView: webView },
    './Button': { Button: button },
    './navigation': navigation,
    './company': company,
    './switch': placement,
    './usePage': { usePage: () => screen },
    './visibility': visibility,
  };
  modules['./brand'] = load('brand.ts', modules);
  modules['./tokens'] = load('tokens.ts', modules);
  modules['./SwitchButton'] = load('SwitchButton.tsx', modules);
  modules['./Screens'] = load('Screens.tsx', modules);
  return modules;
}

function elements(node) {
  if (!node?.props) {
    return [];
  }
  if (typeof node.type === 'function') {
    return elements(node.type(node.props));
  }
  return [node, ...[node.props.children].flat(2).flatMap(elements)];
}

function firstSetup(offline) {
  const modules = modulesFor();
  modules.react.useState = () => [{ site: null }];
  Object.assign(modules, {
    'expo-network': { useNetworkState: () => ({ isConnected: !offline }) },
    './useAlerts': { useAlerts: () => ({}) },
    './look': { useLook() {} },
    './saved': saved,
    './address': { ...address, setupAddress: () => site.address },
  });
  const { App } = load('App.tsx', modules);
  const find = App().props.children.find(
    (child) => child?.type === modules['./Screens'].FindScreen,
  );
  modules.react.useState = (initial) => [initial];
  return elements(find);
}

test('first setup hides both scan and work email while offline', () => {
  const buttons = (offline) => firstSetup(offline).filter((item) => item.type === button);
  assert.equal(buttons(false).length, 2);
  assert.equal(buttons(true).length, 0);
  assert.ok(firstSetup(true).some(({ props }) => props.children === navigation.failure(true)));
});

function learner(screen, props) {
  const modules = modulesFor(screen);
  const { Learner } = load('Learner.tsx', modules);
  const nodes = elements(Learner({ site, change: assert.fail, ...props }));
  return { nodes, styles: modules['./tokens'].styles };
}

test('the switch waits for a position and overlays the page without a row', () => {
  const waiting = learner(page);
  assert.ok(!waiting.nodes.some(({ type }) => type === pressable));
  const { nodes, styles } = learner({ ...page, position: { right: 68 } });
  assert.ok(!nodes.some(({ props }) => props.style === styles.switchRow));
  const { props } = nodes.find(({ type }) => type === pressable);
  const style = Object.assign({}, ...props.style({ pressed: false }));
  assert.equal(style.right, 68);
  assert.equal(style.width, 40);
});

test('the whole Switch LMS touch target stays in the fallback row', () => {
  const { nodes, styles } = learner({ ...page, position: { row: true } });
  assert.equal(placement.switchPlace(page.shown, site.address, 'Sign in'), 'beside');
  const row = nodes.findIndex(({ props }) => props.style && props.style === styles.switchRow);
  const web = nodes.findIndex(({ type }) => type === webView);
  assert.ok(row >= 0 && row < web);
  const { props } = nodes.find(({ type }) => type === pressable);
  const style = Object.assign({}, ...props.style({ pressed: false }));
  assert.ok(style.top + style.height + props.hitSlop <= styles.switchRow.height);
});

test('a warning with a retry action keeps Try again beside the account action', (t) => {
  const account = { notice: 'Confirm your email address first', retry: t.mock.fn() };
  const { nodes } = learner({ ...page, account, loading: true, changeAccount: assert.fail });
  const retry = nodes.find(({ props }) => props.label === 'Try again');
  assert.equal(retry?.props.onPress, account.retry);
});

test('a mismatch offers account change first and Back second over the mounted web page', (t) => {
  const changeAccount = t.mock.fn();
  const leave = t.mock.fn();
  const notice = 'You are signed in to Evening classes';
  const { nodes } = learner(
    { ...page, account: { notice }, loading: true, changeAccount },
    { leave },
  );
  assert.ok(nodes.some(({ props }) => props.children === notice));
  assert.ok(nodes.some(({ type }) => type === webView));
  const actions = nodes.filter(({ type }) => type === button).map(({ props }) => props);
  assert.deepEqual(
    actions.map(({ label }) => label),
    ['Use another account', 'Go back'],
  );
  assert.equal(actions[0].onPress, changeAccount);
  assert.equal(actions[1].onPress, leave);
});
