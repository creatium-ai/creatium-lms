import { describe, expect, it } from 'vitest';
import { choicesQuestion } from '../change';

describe('the question before choices go', () => {
  it('says first who has the choice, then what they lose', () => {
    expect(choicesQuestion('Office', [{ name: 'Lisbon', people: 2 }], false)).toEqual({
      title: 'Delete “Lisbon”?',
      message:
        '2 people have “Lisbon”. They will then have nothing in Office. This cannot be undone.',
      lines: [],
      confirm: 'Delete for 2 people',
    });
  });

  it('names each of several choices below', () => {
    const lost = [
      { name: 'Lisbon', people: 2 },
      { name: 'Porto', people: 1 },
    ];
    expect(choicesQuestion('Office', lost, false)).toEqual({
      title: 'Delete these choices?',
      message: 'Whoever has one of them will then have nothing in Office. This cannot be undone.',
      lines: ['2 people have “Lisbon”.', '1 person has “Porto”.'],
      confirm: 'Delete for 3 people',
    });
  });

  it('says when it is about others by now', () => {
    expect(choicesQuestion('Office', [{ name: 'Lisbon', people: 1 }], true).message).toBe(
      'It is about other people by now, so nothing was changed. 1 person has “Lisbon”. This person will then have nothing in Office. This cannot be undone.',
    );
  });
});
