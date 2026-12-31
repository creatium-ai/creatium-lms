import assert from 'node:assert/strict';
import test from 'node:test';
import { mountPage } from './page.mjs';

const site = { address: 'https://learn.example/harbor', name: 'Harbor' };

test('a start without a connection opens the page once the phone is back online', () => {
  const render = mountPage(site, {});
  render(true);
  assert.equal(render(true).problem.title, 'You’re offline');
  render(false);
  const page = render(false);
  assert.equal(page.problem, undefined);
  assert.equal(page.loading, true);
});

test('a page that is open stays as it is when the connection drops and returns', () => {
  const render = mountPage(site, {});
  const page = render(false);
  page.setLoading(false);
  const { source } = render(false);
  render(true);
  render(false);
  const back = render(false);
  assert.equal(back.source, source);
  assert.equal(back.loading, false);
});
