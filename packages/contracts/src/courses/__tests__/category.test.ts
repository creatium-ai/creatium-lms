import { describe, expect, it } from 'vitest';
import { RenameCategoryBody } from '../category.js';

const pathsOf = (body: unknown) =>
  RenameCategoryBody.safeParse(body).error?.issues.map(({ path }) => path.join('.'));

describe('a new name for a category', () => {
  it('comes without the spaces around it, like the old one', () => {
    expect(RenameCategoryBody.parse({ from: ' Sales ', to: '  Field sales ' })).toEqual({
      from: 'Sales',
      to: 'Field sales',
    });
  });

  it.each([
    ['nothing', { to: '' }],
    ['only spaces', { to: '   ' }],
    ['more than 60 letters', { to: 'x'.repeat(61) }],
    ['two lines', { to: 'Field\nsales' }],
  ])('is refused as %s, and says which name it is', (_, wrong) => {
    expect(pathsOf({ from: 'Sales', ...wrong })).toContain('to');
  });

  it('needs the name of a category: the courses without one have nothing to rename', () => {
    expect(pathsOf({ from: '', to: 'Sales' })).toEqual(['from']);
  });
});
