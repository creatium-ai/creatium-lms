import { describe, expect, it } from 'vitest';
import { ADD_NAMES, choicesFor, stepTo } from '../add-choices';

describe('the choices of the add menu', () => {
  it('are those with a word that starts with what is typed', () => {
    expect(choicesFor('')).toEqual(ADD_NAMES);
    expect(choicesFor('VI')).toEqual(['video']);
    expect(choicesFor('em')).toEqual(['embed']);
    expect(choicesFor('ideo')).toEqual([]);
  });

  it('go left and right around, and up and down by a row', () => {
    expect(stepTo('ArrowRight', 7, 8)).toBe(0);
    expect(stepTo('ArrowLeft', 0, 8)).toBe(7);
    expect(stepTo('ArrowDown', 1, 8)).toBe(5);
    expect(stepTo('ArrowDown', 5, 8)).toBe(5);
    expect(stepTo('ArrowUp', 5, 8)).toBe(1);
    expect(stepTo('a', 5, 8)).toBeNull();
  });
});
