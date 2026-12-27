import { cleanup, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, expect, it } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { SaveNote } from '../SaveNote';
import { STATE_TEXT, type SaveState } from '../write-copy';

afterEach(cleanup);

function show(state: SaveState, isStuck = false) {
  const props = {
    writing: { state },
    pictures: { problem: 'Table pasted as text.' },
    isStuck,
  } as unknown as ComponentProps<typeof SaveNote>;
  renderInTheme(<SaveNote {...props} />);
  return screen.getByRole('status').textContent;
}

it.each(['too_long', 'too_many_embeds', 'refused', 'failed', 'changed', 'waiting'] as const)(
  'shows %s ahead of a paste notice',
  (state) => {
    expect(show(state, true)).toBe(STATE_TEXT[state]);
  },
);

it('keeps the paste notice once the page is saved', () => {
  expect(show('saved')).toBe('Table pasted as text.');
});

it('says what somebody else changed, while the words themselves are kept', () => {
  const props = {
    writing: { state: 'saved' },
    pictures: {},
    isStuck: false,
    meanwhile: 'It is called “Theirs” there now.',
  } as unknown as ComponentProps<typeof SaveNote>;
  renderInTheme(<SaveNote {...props} />);
  expect(screen.getByRole('status').textContent).toBe('It is called “Theirs” there now.');
});
