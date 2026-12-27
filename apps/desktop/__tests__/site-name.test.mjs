import assert from 'node:assert/strict';
import test from 'node:test';
import { siteName } from '../site-name.mjs';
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
