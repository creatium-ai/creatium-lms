import assert from 'node:assert/strict';
import test from 'node:test';
import { URL } from 'node:url';
import { runInNewContext } from 'node:vm';
import { choose, decide, update } from '../src/home.ts';
import { savedHome } from '../src/saved.ts';
import { mountPage } from './page.mjs';

const origin = 'https://learn.example';
const learner = '/learner';
const previous = { address: 'https://old.example/' };
const main = 'main#learner-main';
const signIn = '/sign-in';
const single = origin + '/';
const timers = { apis: ['setTimeout'] };

function trial(path, { address = single, content, returnTo, warning } = {}) {
  let home = decide(choose({ site: previous, opened: true }, address, null), true);
  const render = mountPage(home.site, {
    setup: { retry: assert.fail },
    save: (next, page) => (home = update(home, next, page)),
  });
  const location = new URL(path, origin);
  const document = {
    querySelector(selector) {
      if (selector === main) {
        return content;
      }
      if (selector === '[data-message]') {
        return warning;
      }
      assert.match(selector, /form\[action="\/auth\/sign-in"\]\[method="post"\].*returnTo/);
      return returnTo && { value: returnTo };
    },
  };
  const page = render();
  location.replace = (reply) => render().answer(reply);
  page.view.current = {
    injectJavaScript(script) {
      assert.equal(savedHome(home), undefined);
      runInNewContext(script, { location, document });
    },
  };
  page.loaded({ url: location.href, title: 'Home · Evening classes' });
  return { home, problem: render().problem };
}

test('a bare setup link cannot replace the saved LMS with an unrelated page', (t) => {
  t.mock.timers.enable(timers);
  for (const [path, options] of [
    ['/docs', { content: true }],
    [learner, {}],
    [learner, { content: true, warning: true }],
    [signIn, { returnTo: '/other' }],
  ]) {
    const { home, problem } = trial(path, options);
    assert.equal(savedHome(home), undefined);
    assert.equal(home.previous, previous);
    assert.ok(problem);
  }
});

test('a single company needs a learner page or matching sign-in form without an account row', (t) => {
  t.mock.timers.enable(timers);
  for (const address of [single, origin + learner]) {
    const result = trial(learner, { address, content: true });
    assert.deepEqual(JSON.parse(savedHome(result.home)), { address, name: 'Evening classes' });
    for (const path of [learner, signIn]) {
      const { home } = trial(path, { address, returnTo: path });
      assert.equal(JSON.parse(savedHome(home)).address, address);
    }
  }
});

test('a single company can open its admin area after sign-in, never as a setup redirect', (t) => {
  t.mock.timers.enable(timers);
  const admin = '/admin';
  assert.equal(savedHome(trial(admin).home), undefined);
  const site = { address: single };
  const props = {
    onSignIn: () => {
      props.recheck = (match) => {
        assert.equal(match, true);
        props.recheck = undefined;
      };
    },
  };
  const render = mountPage(site, props);
  const location = new URL(admin, origin);
  const document = { querySelector: (selector) => selector === 'main#admin-main' };
  location.replace = (reply) => render().answer(reply);
  const page = render();
  page.view.current = {
    injectJavaScript: (script) => runInNewContext(script, { location, document }),
  };
  page.loaded({ url: origin + '/auth/sign-in' });
  page.checkReturn(location.href);
  assert.equal(render().loading, true);
  render().loaded({ url: location.href });
  assert.equal(render().loading, false);
});
