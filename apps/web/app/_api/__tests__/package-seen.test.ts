// @vitest-environment node
import { expect, it } from 'vitest';
import { seenQuery } from '../package-seen';

const ID = '77777777-7777-4777-8777-777777777701';
const asked = (query: string) => seenQuery(new Request(`http://lms.test/x${query}`));

it('passes on which package the page showed', () => {
  expect(asked(`?seenPackage=${ID}`)).toBe(`?seenPackage=${ID}`);
  expect(asked('?seenPackage=none')).toBe('?seenPackage=none');
});

it('adds nothing for a page that does not say, and passes nothing else on', () => {
  expect(asked('')).toBe('');
  expect(asked('?other=1')).toBe('');
});

it.each(['?seenPackage=', '?seenPackage=old', `?seenPackage=${ID}%26x=1`])(
  'refuses %s, as the package would else go in without being compared',
  (query) => expect(asked(query)).toBeNull(),
);
