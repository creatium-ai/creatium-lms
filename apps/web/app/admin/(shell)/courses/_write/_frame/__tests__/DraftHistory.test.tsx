import { screen, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import {
  answer,
  body,
  button,
  doc,
  id,
  now,
  older,
  open,
  page,
  press,
  restore,
  send,
  show,
  version,
} from './history-setup';

const savedPageId = 'cccccccc-0000-4000-8000-000000000000';
const saved = { ...page, id: savedPageId, doc: doc('Published') };
const draft = { ...older, writtenAt: new Date(2024, 11, 24, 10).toISOString(), authorName: 'Sam' };

function lists() {
  answer({ versions: [draft] });
  answer({ versions: [older, version] });
}

it.each([true, false])('retries only the failed list (draft failed: %s)', async (draftFailed) => {
  await show(false, id, page.doc, savedPageId);
  answer({ versions: [draft] }, draftFailed ? 503 : 200);
  answer({ versions: [version] }, draftFailed ? 200 : 503);
  answer(saved);
  await open();
  await screen.findByRole('alert');
  const available = draftFailed ? /Mina/ : /Sam/;
  answer({ doc: doc('Earlier') });
  press(available);
  await screen.findByText('Earlier');
  const before = send.mock.calls.length;
  answer({ versions: [draftFailed ? draft : version] });
  press('Try again');
  await screen.findByText(draftFailed ? 'Sam' : 'Mina');
  expect(button(available).getAttribute('aria-current')).toBe('true');
  expect(send.mock.calls.slice(before).map(([url]) => url)).toEqual([
    `/admin-api/lesson-pages/${draftFailed ? id : savedPageId}/versions`,
  ]);
});

it('interleaves the two histories and previews and restores a draft version on its own page', async () => {
  await show(false, id, page.doc, savedPageId);
  lists();
  answer(saved);
  await open();
  await screen.findByText('Sam');
  const nav = screen.getByRole('navigation', { name: 'Version history' });
  expect(within(nav).getAllByRole('button')).toEqual([
    button(now),
    button('Last saved with the course'),
    button(/Mina/),
    button(/Sam/),
    button(/Unknown author/),
  ]);
  const path = `/admin-api/lesson-pages/${id}/versions/${draft.id}`;
  answer({ doc: doc('Earlier draft') });
  press(/Sam/);
  await screen.findByText('Earlier draft');
  expect(send.mock.lastCall?.[0]).toBe(path);
  answer({ id, revision: 4 });
  answer({ ...page, revision: 4, doc: doc('Earlier draft') });
  press(restore);
  expect((await body()).textContent).toBe('Earlier draft');
  expect(send).toHaveBeenCalledWith(
    path + '/restore',
    expect.objectContaining({ method: 'POST', body: '{"revision":3}' }),
  );
});

it('distinguishes matching times and authors only when needed', async () => {
  await show(false, id, page.doc, savedPageId);
  answer({ versions: [{ ...version, id: draft.id }] });
  answer({ versions: [version] });
  answer(saved);
  await open();
  await screen.findAllByText('Mina');
  expect(button(/\(1\).*Mina/)).toBeTruthy();
  expect(button(/\(2\).*Mina/)).toBeTruthy();
});

it('offers a retry when only the saved page failed to load', async () => {
  await show(false, id, page.doc, savedPageId);
  lists();
  answer({}, 503);
  await open();
  expect((await screen.findByRole('alert')).textContent).toContain(
    'The saved page could not be loaded.',
  );
  expect(button(/Sam/)).toBeTruthy();
  answer(saved);
  press('Try again');
  await screen.findByText('Last saved with the course');
  press('Last saved with the course');
  expect(screen.getByText('Published')).toBeTruthy();
  answer({ id, revision: 4 });
  answer({ ...page, revision: 4, doc: saved.doc });
  press(restore);
  expect((await body()).textContent).toBe('Published');
  expect(send).toHaveBeenCalledWith(
    `/admin-api/lesson-pages/${id}`,
    expect.objectContaining({
      method: 'PUT',
      body: JSON.stringify({ revision: 3, doc: saved.doc, keepPrevious: true }),
    }),
  );
});
