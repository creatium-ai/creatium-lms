import assert from 'node:assert/strict';
import test from 'node:test';
import { URL } from 'node:url';
import { runInNewContext } from 'node:vm';
import { cancel, checked, choose, update } from '../src/home.ts';
import { requireCheck, savedHome } from '../src/saved.ts';
import { accountReply, mountPage } from './page.mjs';

const origin = 'https://learn.example';
const first = { address: origin + '/harbor', name: 'Evening classes' };
const target = origin + '/bay';
const entry = target + '/learner';
const url = origin + '/learner';
const active = 'harbor';
const original = { site: first, opened: true };
const action = origin + '/auth/sign-out';

function trial(t, link = entry) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let home = checked(choose(original, link, target), active, target);
  const site = { ...home.site, name: 'Morning classes' };
  home = update(home, site);
  const render = mountPage(site, {
    previous: home.previous,
    setup: { retry: assert.fail },
    save: (next, page) => (home = update(home, next, page)),
    onSignIn: (address) => (home = requireCheck(home, address)),
  });
  let script;
  const page = render();
  page.view.current = { injectJavaScript: (value) => (script = value) };
  page.loaded({ url });
  return { render, home: () => home, script: () => script };
}

async function check(view, options) {
  const reply = await accountReply(view.script(), url, {
    main: 'main#learner-main',
    slug: active,
    ...options,
  });
  assert.equal(view.render().answer(reply), true);
  return view.render();
}

function submit(script) {
  let field, submitted;
  const form = {
    append: (input) => (field = input),
    submit: () => (submitted = true),
  };
  const document = {
    createElement: (tag) => (tag === 'form' ? form : {}),
    body: { append: (element) => assert.equal(element, form) },
  };
  runInNewContext(script, { location: new URL('https://other.example/'), document });
  assert.equal(submitted, undefined);
  runInNewContext(script, { location: new URL(url), document });
  assert.equal(submitted, true);
  assert.equal(form.action, action);
  assert.equal(form.method, 'post');
  assert.equal(field.name, 'returnTo');
  assert.equal(field.value, new URL(entry).pathname);
}

test('an account mismatch names the active LMS and Back keeps its saved home', async (t) => {
  const view = trial(t, target);
  const page = await check(view);
  assert.equal(page.account.notice, 'You are signed in to Evening classes');
  assert.equal(page.loading, true);
  t.mock.timers.tick(30000);
  assert.equal(view.render().problem, undefined);
  assert.equal(savedHome(view.home()), undefined);
  const back = cancel(view.home());
  assert.equal(back.site.address, first.address);
  assert.equal(savedHome(update(back, back.site, true)), savedHome(original));
});

test('an unknown active company uses the fallback instead of the saved name', async (t) => {
  const page = await check(trial(t), { slug: 'shore' });
  assert.equal(page.account.notice, 'You are signed in to another LMS');
});

test('changing accounts posts in the same view and waits for the requested form', async (t) => {
  const view = trial(t);
  const page = await check(view, { name: 'Study group' });
  assert.equal(page.account.notice, 'You are signed in to Study group');
  page.changeAccount();
  submit(view.script());
  assert.equal(savedHome(view.home()), undefined);
  assert.equal(cancel(view.home()).recheck, true);
  page.guard.visit(action);
  const logout =
    'https://login.example/protocol/openid-connect/logout?client_id=lms-web&post_logout_redirect_uri=' +
    encodeURIComponent(entry);
  assert.equal(page.guard.visit(logout), 'inside');
  view.render().loaded({ url: logout });
  assert.equal(view.render().loading, false);
  assert.equal(savedHome(view.home()), undefined);
  view.render().checkReturn(entry);
  assert.equal(view.render().loading, true);
  view.render().loaded({ url: entry });
  const location = new URL(entry);
  const document = { querySelector: () => ({ value: location.pathname }) };
  location.replace = (reply) => view.render().answer(reply);
  assert.equal(savedHome(view.home()), undefined);
  runInNewContext(view.script(), { location, document });
  assert.equal(JSON.parse(savedHome(view.home())).address, target);
});

test('after email confirmation Try again reloads and checks the company before saving', async (t) => {
  const view = trial(t);
  const title = 'Confirm your email address first';
  const message = {
    querySelector(selector) {
      if (selector === 'h1') {
        return { textContent: title };
      }
      return (
        selector === 'form[action="/auth/sign-out"][method="post"]' ||
        selector === '[data-steps] > button'
      );
    },
  };
  const page = await check(view, { message });
  assert.equal(page.account.notice, title);
  const reload = t.mock.fn();
  page.view.current.reload = reload;
  page.account.retry();
  assert.equal(reload.mock.callCount(), 1);
  assert.equal(view.render().account, undefined);
  assert.equal(view.render().loading, true);
  view.render().loaded({ url });
  assert.equal(savedHome(view.home()), undefined);
  await check(view, { slug: 'bay' });
  assert.equal(JSON.parse(savedHome(view.home())).address, target);
});

for (const title of ['You are not on the list yet', 'Your account is turned off']) {
  test('changing accounts from the warning "' + title + '"', async (t) => {
    const view = trial(t);
    const message = {
      querySelector: (selector) =>
        selector === 'h1'
          ? { textContent: title }
          : selector === 'form[action="/auth/sign-out"][method="post"]',
    };
    const page = await check(view, { message });
    assert.equal(page.account.notice, title);
    assert.equal(savedHome(view.home()), undefined);
    page.changeAccount();
    submit(view.script());
  });
}
