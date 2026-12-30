import assert from 'node:assert/strict';
import test from 'node:test';
import * as company from '../src/company.ts';
import * as navigation from '../src/navigation.ts';
import * as verify from '../src/verify.ts';
import { load } from './render.mjs';

const origin = 'https://learn.example';
const site = { address: origin + '/harbor' };
const url = origin + '/learner';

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

function restore(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const react = hooks();
  const { usePage } = load('usePage.ts', {
    react,
    './company': company,
    './navigation': navigation,
    './verify': verify,
  });
  const props = { site, under: true, recheck: assert.fail, save: assert.fail };
  function render(offline = false) {
    react.reset();
    return usePage({ ...props, offline });
  }
  const page = render();
  page.view.current = { injectJavaScript: t.mock.fn() };
  page.loaded({ url, title: 'Home' });
  assert.equal(page.view.current.injectJavaScript.mock.callCount(), 1);
  const script = page.view.current.injectJavaScript.mock.calls[0].arguments[0];
  const prefix = script.match(/lms-check:\/\/account\/\d+\//)[0];
  const reply = (slug = '') => render().answer(prefix + (slug && '%2F' + slug));
  return { render, props, reply };
}

test('loading the web page does not uncover it before the account answers', (t) => {
  const { render, props, reply } = restore(t);
  props.recheck = (match) => {
    assert.equal(match, true);
    props.recheck = undefined;
  };
  assert.equal(render().loading, true);
  assert.equal(reply('harbor'), true);
  assert.equal(render().loading, false);
});

test('a slow account check can cover the page for at most eight seconds', (t) => {
  const { render } = restore(t);
  t.mock.timers.tick(7999);
  assert.equal(render().loading, true);
  t.mock.timers.tick(1);
  assert.equal(render().loading, false);
});

test('a different company still counts after the timeout', (t) => {
  const { props, reply } = restore(t);
  props.recheck = t.mock.fn();
  t.mock.timers.tick(8000);
  assert.equal(reply('bay'), true);
  assert.deepEqual([...props.recheck.mock.calls[0].arguments], [false, 'bay']);
});

test('going offline releases the cover without reloading the page', (t) => {
  const { render, reply } = restore(t);
  const online = render();
  const offline = render(true);
  assert.equal(offline.loading, false);
  assert.equal(offline.problem, undefined);
  assert.equal(offline.view.current, online.view.current);
  assert.equal(reply(), true);
  assert.equal(render().loading, false);
});
