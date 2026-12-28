import { describe, expect, it } from 'vitest';
import { PackageSeen } from '../item-package.js';
import { CourseItem } from '../modules.js';

const ID = 'AAAAAAAA-0000-4000-8000-00000000000B';
const link = { kind: 'link', url: 'https://example.test', completionRule: 'on_confirm' };
const item = { id: ID, title: 'Page', description: null, content: link, started: false };

describe('the package that was seen', () => {
  it('is an id as the database writes it, none, or left out', () => {
    expect(PackageSeen.parse({ seenPackage: ID })).toEqual({ seenPackage: ID.toLowerCase() });
    expect(PackageSeen.parse({ seenPackage: 'none' })).toEqual({ seenPackage: 'none' });
    expect(PackageSeen.parse({})).toEqual({});
  });

  it.each([{ seenPackage: '' }, { seenPackage: 'the old one' }, { seen: 'none' }])(
    'is not %j, so a mistake is never taken for nothing to compare',
    (query) => expect(PackageSeen.safeParse(query).success).toBe(false),
  );
});

it('an item of an API from before says nothing about its package', () => {
  expect(CourseItem.parse(item)).toEqual(item);
  expect(CourseItem.parse({ ...item, package: null }).package).toBeNull();
});
