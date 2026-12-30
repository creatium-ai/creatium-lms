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
  const { style, children } = Button({ label: 'Try again', onPress() {}, ...props }).props;
  const merge = (styles) => Object.assign({}, ...styles.flat(2).filter(Boolean));
  const look = (pressed) => ({
    ...merge(style({ pressed })),
    label: merge(children({ pressed }).props.children[1].props.style).color,
  });
  return { up: look(false), down: look(true) };
}

test('a pressed button in the company color gets darker and stays solid', () => {
  const { up, down } = mount('#1F7A5C');
  assert.equal(up.backgroundColor, '#1F7A5C');
  assert.equal(down.backgroundColor, '#1a684e');
  assert.equal(down.opacity, undefined);
  // The standard gradient would cover the color.
  assert.deepEqual([up.backgroundImage, down.backgroundImage], ['none', 'none']);
});

test('a pressed button in a color near black gets lighter, so the press shows', () => {
  assert.equal(mount('#000000').down.backgroundColor, '#282828');
  assert.equal(mount('#101820').down.backgroundColor, '#384048');
});

test('without a company color the standard look stays, and a second button only colors its words', () => {
  const standard = mount(undefined);
  assert.notEqual(standard.up.backgroundColor, '#1F7A5C');
  const plain = mount(undefined, { secondary: true });
  const { up, down } = mount('#1F7A5C', { secondary: true });
  assert.equal(up.backgroundColor, plain.up.backgroundColor);
  assert.equal(up.label, '#1F7A5C');
  assert.deepEqual(down, plain.down);
});
