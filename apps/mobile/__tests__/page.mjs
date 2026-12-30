import assert from 'node:assert/strict';
import * as company from '../src/company.ts';
import * as navigation from '../src/navigation.ts';
import * as placement from '../src/switch.ts';
import * as verify from '../src/verify.ts';
import { load } from './render.mjs';

function hooks() {
  const slots = [];
  let index;
  function useState(initial) {
    const key = index++;
    if (!(key in slots)) {
      slots[key] = typeof initial === 'function' ? initial() : initial;
    }
    return [slots[key], (value) => (slots[key] = value)];
  }
  function useEffect(effect, deps) {
    const key = index++;
    const last = slots[key];
    if (!last || deps.some((dep, i) => dep !== last.deps[i])) {
      last?.cleanup?.();
      slots[key] = { deps, cleanup: effect() };
    }
  }
  const useRef = (current) => useState({ current })[0];
  return { useState, useRef, useEffect, reset: () => (index = 0) };
}

export function mountPage(site, props) {
  const react = hooks();
  const modules = {
    react,
    'react-native': { Dimensions: { get: () => ({ width: 390 }) } },
    './company': company,
    './navigation': navigation,
    './switch': placement,
    './verify': verify,
  };
  modules['./useRecovery'] = load('useRecovery.ts', modules);
  const { usePage } = load('usePage.ts', modules);
  return function render(offline = false) {
    react.reset();
    return usePage({ site, under: true, save: assert.fail, ...props, offline });
  };
}
