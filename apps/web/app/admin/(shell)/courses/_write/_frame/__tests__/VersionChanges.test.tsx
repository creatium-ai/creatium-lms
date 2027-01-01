import { screen, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { answer, button, choose, doc, now, press, restore, show } from './history-setup';

const then = 'Only in this version';
const today = 'Only in the page now';

it('marks what only the version has and what only the page has now, and hides it again', async () => {
  await show();
  await choose();
  expect(screen.queryByText('As written')).toBeNull();
  press('Show changes');
  const [was, is] = [
    screen.getByRole('group', { name: then }),
    screen.getByRole('group', { name: today }),
  ];
  expect(within(was).getByText('Earlier words')).toBeTruthy();
  expect(within(is).getByText('As written')).toBeTruthy();
  expect(screen.getByText('1 part only in this version, 1 only in the page now.')).toBeTruthy();
  expect(button(restore)).toHaveProperty('disabled', false);
  press('Hide changes');
  expect(screen.queryByRole('group', { name: today })).toBeNull();
  expect(screen.getByText('Earlier words')).toBeTruthy();
});

it('says so when nothing differs, and offers no comparing of the page with itself', async () => {
  await show();
  await choose();
  press(now);
  expect(screen.queryByRole('button', { name: 'Show changes' })).toBeNull();
  answer({ doc: doc('As written') });
  press(/Unknown author/);
  await screen.findByRole('button', { name: 'Show changes' });
  await screen.findAllByText('As written');
  press('Show changes');
  expect(await screen.findByText('The content is the same as the page now.')).toBeTruthy();
  expect(screen.queryByRole('group', { name: then })).toBeNull();
});
