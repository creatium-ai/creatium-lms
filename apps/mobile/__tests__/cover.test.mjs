import assert from 'node:assert/strict';
import test from 'node:test';
import * as navigation from '../src/navigation.ts';
import { rechecked, requireCheck, restoreHome, savedHome } from '../src/saved.ts';
import { accountReply, mountPage } from './page.mjs';

const origin = 'https://learn.example';
const site = { address: origin + '/harbor' };
const auth = origin + '/auth/sign-in';
const learner = '/learner';
const url = origin + learner;
const entry = site.address + learner;
const mount = (props) => mountPage(site, props);
const active = 'harbor';
const other = 'bay';
const replyPrefix = /lms-check:\/\/account\/\d+\//;

function mockTimers(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
}

function restore(t) {
  mockTimers(t);
  const props = { recheck: assert.fail };
  const render = mount(props);
  const page = render();
  page.view.current = { injectJavaScript: t.mock.fn() };
  page.loaded({ url, title: 'Home' });
  assert.equal(page.view.current.injectJavaScript.mock.callCount(), 1);
  const script = page.view.current.injectJavaScript.mock.calls[0].arguments[0];
  const prefix = script.match(replyPrefix)[0];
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
  assert.equal(reply(active), true);
  assert.equal(render().loading, false);
});

test('a company link opens the learner page for admins too', (t) => {
  mockTimers(t);
  function source(address) {
    const render = mount({ setup: { retry: assert.fail }, site: { address } });
    return render().source.uri;
  }
  assert.equal(source(site.address), entry);
  assert.equal(source(site.address + '/'), entry);
  assert.equal(source(url), url);
});

test('a bare home opens the learner page', (t) => {
  mockTimers(t);
  const render = mount({ site: { address: origin + '/' } });
  assert.equal(render().source.uri, url);
});

function signIn(t) {
  mockTimers(t);
  let home = restoreHome(JSON.stringify(site));
  const props = {
    save: t.mock.fn(),
    onSignIn(address) {
      home = requireCheck(home, address);
      props.recheck = home.recheck ? checkSaved : undefined;
    },
    recheck: checkSaved,
  };
  function checkSaved(match, slug) {
    home = rechecked(home, match, slug);
    props.recheck = home.recheck ? checkSaved : undefined;
  }
  const render = mount(props);
  const scripts = [];
  const form = render();
  form.view.current = { injectJavaScript: (script) => scripts.push(script) };
  const answer = (slug) => render().answer(scripts.at(-1).match(replyPrefix)[0] + '%2F' + slug);
  form.loaded({ url: entry });
  assert.equal(answer(active), true);
  assert.equal(render().loading, false);
  render().loaded({ url: auth });
  assert.equal(scripts.length, 1);
  return { render, answer, scripts, saved: () => savedHome(home) };
}

test('after sign-in, the learner page stays covered and a different company clears the home', (t) => {
  const { render, answer, scripts, saved } = signIn(t);
  render().checkReturn(url);
  assert.equal(render().loading, true);
  render().loaded({ url });
  assert.equal(scripts.length, 2);
  assert.match(scripts.at(-1), /fetch\('\/account\/lms'/);
  assert.equal(render().loading, true);
  assert.equal(answer(other), true);
  assert.equal(saved(), null);
});

test('a matching account after sign-in uncovers the page and ends the check', (t) => {
  const { render, answer, scripts, saved } = signIn(t);
  render().loaded({ url });
  assert.equal(render().loading, true);
  assert.equal(answer(active), true);
  assert.equal(render().loading, false);
  assert.equal(saved(), JSON.stringify(site));
  render().loaded({ url });
  assert.equal(scripts.length, 2);
});

test('a second sign-in covers the shared home and checks the new account', (t) => {
  const { render, answer, scripts, saved } = signIn(t);
  render().loaded({ url });
  assert.equal(answer(active), true);
  render().loaded({ url: origin + '/auth/sign-out' });
  render().loaded({ url: site.address });
  render().loaded({ url: auth });
  render().checkReturn(url);
  assert.equal(render().loading, true);
  render().loaded({ url });
  assert.equal(scripts.length, 3);
  assert.equal(answer(other), true);
  assert.equal(saved(), null);
});

for (const company of [active, other]) {
  test('an admin returning after sign-out is checked against ' + company, async (t) => {
    const { render, answer, scripts, saved } = signIn(t);
    render().loaded({ url });
    assert.equal(answer(active), true);
    render().loaded({ url: origin + '/auth/sign-out' });
    render().loaded({ url: site.address });
    render().loaded({ url: auth });
    const admin = origin + '/admin';
    render().checkReturn(admin);
    assert.equal(render().loading, true);
    render().loaded({ url: admin });
    const options = { main: 'main#admin-main', slug: company };
    const reply = await accountReply(scripts.at(-1), admin, options);
    assert.equal(render().loading, true);
    assert.equal(render().answer(reply), true);
    assert.equal(saved(), company === active ? JSON.stringify(site) : null);
    if (company === active) {
      assert.equal(render().loading, false);
    }
  });
}

test('a warning after sign-in offers a way out without failing the saved check', (t) => {
  const { render, scripts, saved } = signIn(t);
  render().loaded({ url });
  const prefix = scripts.at(-1).match(replyPrefix)[0];
  const notice = 'Your account is turned off';
  assert.equal(render().answer(prefix + 'warning?' + encodeURIComponent(notice)), true);
  assert.equal(render().account.notice, notice);
  t.mock.timers.tick(30000);
  assert.equal(render().problem, undefined);
  assert.equal(saved(), JSON.stringify(site));
  render().changeAccount();
  assert.match(scripts.at(-1), /auth\/sign-out/);
});

test('a saved company stays covered until an unanswered check offers retry', (t) => {
  const { render, reply } = restore(t);
  t.mock.timers.tick(8000);
  assert.equal(render().loading, true);
  t.mock.timers.tick(12000);
  const failed = render();
  assert.equal(failed.problem.title, navigation.failure(false));
  assert.equal(reply(active), true);
  failed.retry();
  assert.equal(render().source.uri, entry);
  assert.equal(render().loading, true);
  assert.equal(render().problem, undefined);
});

test('a slow reply can identify a different company', (t) => {
  const { props, reply } = restore(t);
  props.recheck = t.mock.fn();
  t.mock.timers.tick(8000);
  assert.equal(reply(other), true);
  assert.deepEqual([...props.recheck.mock.calls[0].arguments], [false, other]);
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
