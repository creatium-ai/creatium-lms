import { cleanup, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, expect, it } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { SaveNote } from '../SaveNote';
import { CHANGED_COPY, STATE_TEXT, WRITE_COPY, type SaveState } from '../write-copy';

const WITH_COURSE = 'Kept when you save the course';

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

it.each([
  ['saved', false, false, WITH_COURSE],
  ['quiet', true, false, WITH_COURSE],
  ['quiet', false, false, ''],
  ['waiting', false, false, STATE_TEXT.waiting],
  ['saved', false, true, 'Saved'],
  ['saved', false, undefined, 'Saved'],
] as const)(
  'says for %s, with a page before: %s and the course has it: %s, "%s"',
  (state, hasSavedPage, isInCourse, said) => {
    const props = {
      writing: { state },
      pictures: {},
      isStuck: false,
      hasSavedPage,
      isInCourse,
    } as unknown as ComponentProps<typeof SaveNote>;
    renderInTheme(<SaveNote {...props} />);
    expect(screen.getByRole('status').textContent).toBe(said);
  },
);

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

it('offers a choice of names ahead of words that say to press Done again', () => {
  const props = {
    writing: { state: 'saved' },
    pictures: {},
    isStuck: true,
    meanwhile: 'Press Done again.',
    renamed: { title: 'Theirs', settle: () => undefined },
  } as unknown as ComponentProps<typeof SaveNote>;
  renderInTheme(<SaveNote {...props} />);
  expect(screen.getByRole('status').textContent).toBe(
    'Someone else renamed this page to “Theirs”.',
  );
  expect(screen.getAllByRole('button').map(({ textContent }) => textContent)).toEqual([
    CHANGED_COPY.theirs,
    CHANGED_COPY.mine,
    WRITE_COPY.leave,
  ]);
});

it('keeps a long name whole for a screen reader and under the pointer', () => {
  const title = 'Spring at a glance '.repeat(11).slice(0, 200);
  const props = {
    writing: { state: 'saved' },
    pictures: {},
    isStuck: false,
    renamed: { title, settle: () => undefined },
  } as unknown as ComponentProps<typeof SaveNote>;
  renderInTheme(<SaveNote {...props} />);
  const note = screen.getByRole('status');
  const whole = `Someone else renamed this page to “${title}”.`;
  expect(note.textContent).toBe(whole);
  expect(note.title).toBe(whole);
});

it('speaks of the page when the words are what someone else changed', () => {
  const props = {
    writing: { state: 'changed' },
    pictures: {},
    isStuck: false,
    renamed: { title: 'Theirs', settle: () => undefined },
  } as unknown as ComponentProps<typeof SaveNote>;
  renderInTheme(<SaveNote {...props} />);
  expect(screen.getByRole('status').textContent).toBe(STATE_TEXT.changed);
});
