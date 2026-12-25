import { describe, expect, it } from 'vitest';
import { ADD_NAMES, choicesFor, namesHere, stepTo } from '../add-choices';

describe('the choices of the add menu', () => {
  it('are those with a word that starts with what is typed', () => {
    const typed = (text: string) => choicesFor(text, ADD_NAMES);
    expect(typed('')).toEqual(ADD_NAMES);
    expect(typed('VI')).toEqual(['video']);
    expect(typed('em')).toEqual(['embed']);
    expect(typed('scorm')).toEqual(['package']);
    expect(typed('ideo')).toEqual([]);
  });

  it('have a package only where the page can take one', () => {
    expect(namesHere(true)).toEqual(ADD_NAMES);
    expect(namesHere(false)).not.toContain('package');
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
