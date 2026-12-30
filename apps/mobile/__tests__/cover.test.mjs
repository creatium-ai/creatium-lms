import assert from 'node:assert/strict';
import test from 'node:test';
import * as company from '../src/company.ts';
import * as navigation from '../src/navigation.ts';
import * as verify from '../src/verify.ts';
import { load } from './render.mjs';

const origin = 'https://learn.example';
const site = { address: origin + '/harbor' };
const url = origin + '/learner';
const entry = site.address + '/learner';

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

function mount(props) {
  const react = hooks();
  const { usePage } = load('usePage.ts', {
    react,
    './company': company,
    './navigation': navigation,
    './verify': verify,
  });
  return function render(offline = false) {
    react.reset();
    return usePage({ site, under: true, save: assert.fail, ...props, offline });
  };
}

function restore(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const props = { recheck: assert.fail };
  const render = mount(props);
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

test('a company link opens the learner page for admins too', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  function source(address) {
    const render = mount({ setup: { retry: assert.fail }, site: { address } });
    return render().source.uri;
  }
  assert.equal(source(site.address), entry);
  assert.equal(source(site.address + '/'), entry);
  assert.equal(source(url), url);
});

test('a saved company stays covered until an unanswered check offers retry', (t) => {
  const { render, reply } = restore(t);
  t.mock.timers.tick(8000);
  assert.equal(render().loading, true);
  t.mock.timers.tick(12000);
  const failed = render();
  assert.equal(failed.problem.title, navigation.failure(false));
  assert.equal(reply('harbor'), true);
  failed.retry();
  assert.equal(render().source.uri, entry);
  assert.equal(render().loading, true);
  assert.equal(render().problem, undefined);
});

test('a slow reply can identify a different company', (t) => {
  const { props, reply } = restore(t);
  props.recheck = t.mock.fn();
  t.mock.timers.tick(8000);
  assert.equal(reply('bay'), true);
  assert.deepEqual([...props.recheck.mock.calls[0].arguments], [false, 'bay']);
});

test('losing the connection during verification offers retry with the page covered', (t) => {
  const { render } = restore(t);
  assert.equal(render(true).loading, true);
  const failed = render(true);
  assert.equal(failed.problem.title, navigation.failure(true));
  failed.retry();
  assert.equal(render().loading, true);
  assert.equal(render().problem, undefined);
});
