import { expect, it } from 'vitest';
import { lessonsPlace, lessonsTitle } from '../package-copy';

const place = (...titles: string[]) =>
  lessonsPlace({ count: 6, modules: titles.map((title, at) => ({ title, place: at + 1 })) });

it('says how many lessons were added, and where they are', () => {
  expect(lessonsTitle({ count: 6, modules: [] })).toBe('6 lessons are in the course');
  expect(place('Basics')).toBe('In the module “Basics”.');
  expect(place('Basics', 'Tools', 'Rules')).toBe('In the modules “Basics”, “Tools”, and “Rules”.');
});

it('calls a module without a name by its place', () => {
  expect(place('Untitled')).toBe('In Module 1.');
  expect(place('Basics', 'Untitled')).toBe('In the modules “Basics” and Module 2.');
});

it('counts the modules when there are many', () => {
  expect(place('A', 'B', 'C', 'D')).toBe('In 4 modules, in the order of the package.');
});
