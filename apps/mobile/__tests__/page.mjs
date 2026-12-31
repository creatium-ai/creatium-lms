import assert from 'node:assert/strict';
import { URL } from 'node:url';
import { runInNewContext } from 'node:vm';
import * as company from '../src/company.ts';
import * as navigation from '../src/navigation.ts';
import * as placement from '../src/switch.ts';
import * as verify from '../src/verify.ts';
import { load } from './render.mjs';

export function hooks() {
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
  return { useState, useRef, useEffect, useLayoutEffect: useEffect, reset: () => (index = 0) };
}

export function mountPage(site, props) {
  const react = hooks();
  const modules = {
    react,
    'react-native': {
      BackHandler: { addEventListener: () => ({ remove() {} }) },
      Dimensions: { get: () => ({ width: 390 }) },
    },
    './company': company,
    './navigation': navigation,
    './switch': placement,
    './verify': verify,
  };
  modules['./useAlerts'] = load('useAlerts.ts', modules);
  modules['./useRecovery'] = load('useRecovery.ts', modules);
  const { usePage } = load('usePage.ts', modules);
  return function render(offline = false) {
    react.reset();
    return usePage({ site, under: true, save: assert.fail, ...props, offline });
  };
}

export async function accountReply(script, url, { name, message, slug, main }) {
  const location = new URL(url);
  const reply = new Promise((resolve) => (location.replace = resolve));
  const document = { querySelector: (selector) => selector === main || message };
  const fetch = async () => ({ ok: true, text: () => '<main></main>' });
  class DOMParser {
    parseFromString() {
      const row = {
        textContent: location.host + '/' + slug,
        previousElementSibling: { textContent: name },
      };
      return { querySelector: () => row };
    }
  }
  runInNewContext(script, { location, document, fetch, DOMParser });
  return reply;
}
