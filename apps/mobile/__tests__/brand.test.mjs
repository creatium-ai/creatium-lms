import assert from 'node:assert/strict';
import test from 'node:test';
import { load } from './render.mjs';

function mount(color, props = {}) {
  const jsx = (type, given) => ({ type, props: given });
  const modules = {
    react: { createContext: () => ({}), useContext: () => color },
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
    'react-native': { StyleSheet: { create: (styles) => styles }, Platform: { OS: 'ios' } },
  };
  modules['./tokens'] = load('tokens.ts', modules);
  modules['./brand'] = load('brand.ts', modules);
  const { Button } = load('Button.tsx', modules);
  const { style } = Button({ label: 'Try again', onPress() {}, ...props }).props;
  const look = (pressed) => Object.assign({}, ...style({ pressed }).filter(Boolean));
  return { up: look(false), down: look(true) };
}

test('a pressed button in the company color gets darker and stays solid', () => {
  const { up, down } = mount('#1F7A5C');
  assert.equal(up.backgroundColor, '#1F7A5C');
  assert.equal(down.backgroundColor, '#1a684e');
  assert.equal(down.opacity, undefined);
});

test('without a company color, and on a second button, the standard look stays', () => {
  const standard = mount(undefined);
  assert.notEqual(standard.up.backgroundColor, '#1F7A5C');
  assert.deepEqual(mount('#1F7A5C', { secondary: true }), mount(undefined, { secondary: true }));
});
