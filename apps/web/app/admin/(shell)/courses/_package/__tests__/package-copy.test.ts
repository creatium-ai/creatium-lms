import { expect, it } from 'vitest';
import { lessonsPlace, lessonsTitle } from '../package-copy';

const place = (...modules: string[]) => lessonsPlace({ count: 6, modules });

it('says how many lessons were added, and where they are', () => {
  expect(lessonsTitle({ count: 6, modules: [] })).toBe('6 lessons are in the course');
  expect(place('Basics')).toBe('In the module “Basics”.');
  expect(place('Basics', 'Tools', 'Rules')).toBe('In the modules “Basics”, “Tools”, and “Rules”.');
});

it('counts the modules when there are many', () => {
  expect(place('A', 'B', 'C', 'D')).toBe('In 4 modules, in the order of the package.');
});
