import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { pageLabel, siteDetails, siteLabel, siteName, watchName } from '../site-name.mjs';

test('uses only the same-origin learner tab title suffix', () => {
  const address = 'https://academy.example.com/';
  const name = (title) => siteName(title, address + 'courses', address);
  assert.equal(name('Home · Northwind Learning'), 'Northwind Learning');
  assert.equal(name('Lesson · Product · Café 学校'), 'Café 学校');
  for (const bad of [
    'Home',
    'Home · ',
    'Home · https://example.com',
    'Home · learner@example.com',
    'Home · Name\nInjected',
  ]) {
    assert.equal(name(bad), undefined);
  }
  assert.equal(siteName('Home · Different', 'https://example.com/', address), undefined);
});

test('admin and sign-in pages leave the saved learner name alone', () => {
  const address = 'https://learn.example/';
  for (const path of [
    'admin',
    'admin/',
    'admin/people?tab=all',
    'sign-in',
    'sign-up',
    'auth/callback',
    'account/lms',
  ]) {
    assert.equal(siteName('People · School admin', address + path, address), undefined);
  }
  assert.equal(siteName('Home · Your LMS', address + 'learner', address), 'Your LMS');
  assert.equal(siteName('Home · School admin', address + 'learner', address), 'School admin');
});

test('keeps up to 60 Unicode characters of plain text on one line', () => {
  const address = 'https://learn.example/';
  const name = (value) => siteName('Home · ' + value, address, address);
  const limit = 'A'.repeat(59) + '📚';
  assert.equal(name(limit + 'B'.repeat(80)), limit);
  assert.equal(name('Arts & Crafts'), 'Arts & Crafts');
  for (const value of ['A\u0000B', 'A\u202eB', 'A\u2066B', 'A\u2028B', '<b>School</b>']) {
    assert.equal(name(value), undefined);
  }
});

test('shared names include the host and unnamed sites use just the host', () => {
  const first = { address: 'https://one.example/learn' };
  const second = { address: 'https://two.example:8443/home', name: 'School' };
  const sites = [first, second];
  assert.equal(siteDetails(first).name, 'one.example');
  assert.equal(siteLabel(first, sites), 'one.example');
  assert.equal(siteLabel(second, sites), 'School');
  first.name = 'School';
  for (const address of ['https://two.example:8443/home', 'https://one.example/other']) {
    second.address = address;
    for (const site of sites) {
      assert.ok(siteLabel(site, sites).includes(site.address));
      assert.ok(siteLabel(site, sites).includes(site.name));
    }
  }
});

test('a signed-out title leaves room for the company name', () => {
  const data = { address: 'https://learn.example/', name: undefined };
  let title = 'Home · Your LMS';
  const page = Object.assign(new EventEmitter(), {
    getURL: () => data.address,
    getTitle: () => title,
  });
  const names = [];
  watchName({ webContents: page, setTitle() {} }, data, () => names.push(data.name));
  title = 'Home · First school';
  page.emit('page-title-updated');
  assert.deepEqual(names, ['First school']);
});

test('a redirected learner title leaves the saved company unnamed until confirmed', () => {
  const data = { address: 'https://learn.example/first', name: undefined };
  const page = Object.assign(new EventEmitter(), {
    getURL: () => 'https://learn.example/learner',
    getTitle: () => 'Home · Second school',
  });
  let title;
  const win = { webContents: page, setTitle: (value) => (title = value) };
  watchName(win, data, () => {});
  assert.equal(title, 'Second school · learn.example');
  assert.equal(data.name, undefined);
});

test('keeps the last learner name and leaves hosted sign-in titles alone', () => {
  const data = { address: 'https://one.example/home' };
  const page = Object.assign(new EventEmitter(), {
    getURL: () => data.address,
    /** @returns {string} */
    getTitle: () => 'Home',
  });
  const win = { webContents: page, setTitle: (title) => (win.title = title) };
  const saved = [];
  watchName(win, data, () => saved.push(data.name));
  assert.equal(win.title, 'one.example');
  page.getTitle = () => 'Home · School';
  page.emit('page-title-updated');
  page.emit('did-finish-load');
  assert.equal(win.title, 'School · one.example');
  page.getTitle = () => 'Lesson · A\u2067B';
  page.emit('page-title-updated');
  assert.equal(data.name, 'School');
  assert.equal(win.title, 'one.example');
  page.getURL = () => 'https://accounts.example/';
  page.getTitle = () => 'Sign in · Accounts';
  win.setTitle('accounts.example');
  page.emit('did-finish-load');
  assert.equal(win.title, 'accounts.example');
  assert.deepEqual(saved, ['School']);
});

test('an open company with a shared name is shown with its address', () => {
  const sites = [
    { address: 'https://one.example/', name: 'Art school' },
    { address: 'https://two.example/', name: 'Art school' },
  ];
  const label = (title) => {
    const [data] = sites;
    const page = { getTitle: () => title, getURL: () => data.address };
    const saved = { data, label: () => siteLabel(data, sites) };
    return pageLabel({ win: { webContents: page }, saved });
  };
  assert.equal(label('Home · Art school'), 'Art school · https://one.example/');
  assert.equal(label('Home · Other school'), 'Other school');
  assert.equal(label('Home'), 'one.example');
  sites.pop();
  assert.equal(label('Home · Art school'), 'Art school');
});
