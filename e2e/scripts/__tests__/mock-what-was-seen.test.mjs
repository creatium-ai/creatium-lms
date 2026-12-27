// What goes live in the mock API is what was seen, as in the real one.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addModuleBehind, publishedUnseen, saveModules } from '../../mock-api/admin-modules.ts';

const course = (published) => ({
  id: '00000000-0000-4000-8000-0000000000aa',
  title: 'Safety',
  published,
  content: { kind: 'link', url: 'https://learn.example.org/a', completionRule: 'on_confirm' },
});
const lesson = {
  title: 'Read',
  content: { kind: 'link', url: 'https://learn.example.org/b', completionRule: 'on_confirm' },
};
const body = (more) => ({ revision: 0, modules: [{ title: 'One', items: [lesson] }], ...more });
const save = (token, published, more) =>
  saveModules(token, course(published), false, body(more));

test('a save from a page that showed a draft is refused once the course is live', () => {
  const answer = save('refused', true, { wasPublished: false });
  assert.equal(answer.status, 409);
  assert.equal(answer.body.error.code, 'conflict');
  assert.deepEqual(
    answer.body.error.details.map(({ path }) => path),
    ['wasPublished'],
  );
});

test('it goes in when the page knew, for a draft, and for a caller that says nothing', () => {
  assert.equal(save('knew', true, { wasPublished: true }).status, 200);
  assert.equal(save('draft', false, { wasPublished: false }).status, 200);
  assert.equal(save('unpublished', false, { wasPublished: true }).status, 200);
  assert.equal(save('silent', true, {}).status, 200);
});

test('publishing is refused when the lessons changed since they were seen', () => {
  addModuleBehind('seen', course(false), 'Added meanwhile');
  const now = course(false);
  assert.equal(publishedUnseen('seen', now, { revision: 0 })?.body.error.code, 'modules_changed');
  assert.equal(publishedUnseen('seen', now, { revision: 1 }), null);
  assert.equal(publishedUnseen('seen', now, {}), null);
  assert.equal(publishedUnseen('seen', now, undefined), null);
});
