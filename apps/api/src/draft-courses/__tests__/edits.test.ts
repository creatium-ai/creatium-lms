import { describe, expect, it } from 'vitest';
import { type SavedModule } from '@open-lms/contracts';
import { placeOf, withChangedItem, withChangedModule, withItem, withModule } from '../edits.js';

const item = (id: string) => ({ id, title: id.toUpperCase(), description: `About ${id}` });
const MODULES: SavedModule[] = [
  { id: 'm1', title: 'One', items: [item('a'), item('b'), item('c')] },
  { id: 'm2', title: 'Two', items: [item('d')] },
];
const NEW = { title: 'New', description: null };

const shape = (modules: readonly SavedModule[]) =>
  modules.map(({ title, items }) => `${title}: ${items.map((one) => one.title).join('')}`);

describe('a new module', () => {
  it.each([
    [undefined, 2, ['One: ABC', 'Two: D', 'New: ']],
    [1, 0, ['New: ', 'One: ABC', 'Two: D']],
    [2, 1, ['One: ABC', 'New: ', 'Two: D']],
    [99, 2, ['One: ABC', 'Two: D', 'New: ']],
  ])('with place %s stands at %i', (position, at, expected) => {
    const added = withModule(MODULES, 'New', position);
    expect(added.at).toBe(at);
    expect(shape(added.modules)).toEqual(expected);
  });
});

describe('a module that is there', () => {
  const THREE = [...MODULES, { id: 'm3', title: 'Three', items: [] }];

  it.each([
    ['takes a name and stays', 'm2', { title: 'X' }, 1, ['One: ABC', 'X: D', 'Three: ']],
    ['moves to the front', 'M3', { position: 1 }, 0, ['Three: ', 'One: ABC', 'Two: D']],
    ['moves back one place', 'm1', { position: 2 }, 1, ['Two: D', 'One: ABC', 'Three: ']],
    ['moves to the end', 'm1', { position: 99 }, 2, ['Two: D', 'Three: ', 'One: ABC']],
    ['stays when its own place is named', 'm2', { position: 2 }, 1, shape(THREE)],
    ['moves, renamed', 'm2', { title: 'X', position: 1 }, 0, ['X: D', 'One: ABC', 'Three: ']],
  ])('%s', (_name, id, change, at, expected) => {
    const changed = withChangedModule(THREE, id, change);
    expect(changed?.at).toBe(at);
    expect(changed && shape(changed.modules)).toEqual(expected);
  });

  it('keeps its id and all of its lessons', () => {
    const changed = withChangedModule(MODULES, 'm1', { title: 'X', position: 2 });
    expect(changed?.modules[1]).toEqual({ ...MODULES[0], title: 'X' });
  });

  it('is not found', () => {
    expect(withChangedModule(MODULES, 'm3', { title: 'X' })).toBeUndefined();
  });
});

describe('a new lesson', () => {
  it.each([
    ['m1', undefined, ['One: ABCNew', 'Two: D']],
    ['M1', 1, ['One: NewABC', 'Two: D']],
    ['m1', 3, ['One: ABNewC', 'Two: D']],
    ['m2', 50, ['One: ABC', 'Two: DNew']],
  ])('goes into %s at place %s', (moduleId, position, expected) => {
    const place = placeOf(MODULES, moduleId, position);
    expect(place && shape(withItem(MODULES, place, NEW))).toEqual(expected);
  });

  it('has no place in a module the course does not have', () => {
    expect(placeOf(MODULES, 'm3')).toBeUndefined();
  });
});

describe('a lesson that is there', () => {
  it.each([
    ['takes a name and stays', 'b', { title: 'X' }, ['One: AXC', 'Two: D']],
    ['stays when its own module is named', 'b', { moduleId: 'm1' }, ['One: ABC', 'Two: D']],
    ['moves to the front', 'c', { position: 1 }, ['One: CAB', 'Two: D']],
    ['moves back one place', 'a', { position: 2 }, ['One: BAC', 'Two: D']],
    ['moves to the end', 'a', { position: 9 }, ['One: BCA', 'Two: D']],
    ['goes to the end of another module', 'a', { moduleId: 'm2' }, ['One: BC', 'Two: DA']],
    [
      'goes to a place in another one, renamed',
      'B',
      { moduleId: 'M2', position: 1, title: 'X' },
      ['One: AC', 'Two: XD'],
    ],
  ])('%s', (_name, id, change, expected) => {
    const changed = withChangedItem(MODULES, id, change);
    expect(typeof changed === 'object' && shape(changed.modules)).toEqual(expected);
  });

  it('keeps its description and its id, and says where it stands', () => {
    const changed = withChangedItem(MODULES, 'a', { moduleId: 'm2', title: 'X' });
    if (typeof changed !== 'object') {
      throw new Error(changed);
    }
    const { module, item: at } = changed.place;
    expect(changed.modules[module].items[at]).toEqual({
      id: 'a',
      title: 'X',
      description: 'About a',
    });
  });

  it('is not found, or its new module is not', () => {
    expect(withChangedItem(MODULES, 'x', { title: 'X' })).toBe('no_lesson');
    expect(withChangedItem(MODULES, 'a', { moduleId: 'x' })).toBe('no_module');
  });
});

it('never changes the list it was given', () => {
  const before = structuredClone(MODULES);
  withModule(MODULES, 'New', 1);
  withChangedModule(MODULES, 'm1', { title: 'X', position: 2 });
  withItem(MODULES, { module: 0, item: 0 }, NEW);
  withChangedItem(MODULES, 'a', { moduleId: 'm2', title: 'X' });
  expect(MODULES).toEqual(before);
});
