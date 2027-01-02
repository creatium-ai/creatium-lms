import type { PersonPriorLearning } from '@open-lms/contracts';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { personWith } from '../../../../../../test/me';
import { PERSON_ID } from '../../../../../../test/people';
import { renderInTheme } from '../../../../../../test/render';
import { callAdminApi } from '../../../../../_api/admin-call';
import { loadPriorLearning } from '../prior-learning';
import { PriorLearning } from '../PriorLearning';

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock('next/navigation', async (load) => ({
  ...(await load<object>()),
  useRouter: () => ({ refresh }),
}));
vi.mock('../../../../../_api/admin-call', () => ({ callAdminApi: vi.fn() }));

const ID = '6e6e6e6e-0000-4000-8000-000000000003';
const given: PersonPriorLearning = {
  items: [
    {
      id: ID,
      title: 'First aid',
      issuer: 'Harbor Training School',
      issuedOn: '2026-03-01',
      expiresOn: '2029-03-01',
      link: 'https://example.org/c/1',
      file: { type: 'application/pdf', bytes: 20 },
      state: 'waiting',
      reason: null,
      reviewedBy: null,
      reviewedAt: null,
      addedAt: '2026-12-15T09:00:00.000Z',
      revision: 2,
    },
  ],
  canReview: true,
};
const answer = (result: object) => vi.mocked(callAdminApi).mockResolvedValue(result as never);
const load = () => loadPriorLearning(personWith('admin'), PERSON_ID);

async function open(changes: Partial<PersonPriorLearning> = {}) {
  renderInTheme(
    <PriorLearning personId={PERSON_ID} view={{ kind: 'given', ...given, ...changes }} />,
  );
  await userEvent.click(screen.getByRole('button', { name: 'Open First aid' }));
  return within(screen.getByRole('dialog', { name: 'First aid' }));
}

beforeEach(() => {
  vi.mocked(callAdminApi).mockReset();
  refresh.mockReset();
});
afterEach(cleanup);

describe('learning from elsewhere on the page of a person', () => {
  it('is declined only with a reason', async () => {
    answer({ ok: true, data: { items: [] } });
    const dialog = await open();
    expect(dialog.getByText('It completes no course and changes no skill level.')).toBeTruthy();
    await userEvent.click(dialog.getByRole('button', { name: 'Decline' }));
    expect(dialog.getByText(/^Say why/)).toBeTruthy();
    expect(callAdminApi).not.toHaveBeenCalled();

    await userEvent.type(dialog.getByLabelText('Reason'), 'Not your name');
    await userEvent.click(dialog.getByRole('button', { name: 'Decline' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(callAdminApi).toHaveBeenCalledWith(
      expect.objectContaining({
        path: `/progress/people/${PERSON_ID}/prior-learning/${ID}/review`,
        body: { decision: 'decline', revision: 2, reason: 'Not your name' },
      }),
    );
    expect(refresh).toHaveBeenCalled();
  });

  it('stays open and says so when it changed meanwhile', async () => {
    answer({ ok: false, kind: 'conflict', paths: ['body.revision'] });
    const dialog = await open();
    await userEvent.click(dialog.getByRole('button', { name: 'Accept' }));
    expect((await dialog.findByRole('alert')).textContent).toMatch(/just changed/);
    expect(refresh).toHaveBeenCalled();
  });

  it('only shows it to who may not review', async () => {
    const dialog = await open({ canReview: false });
    expect(dialog.queryByRole('button', { name: 'Accept' })).toBeNull();
    const file = dialog.getByRole('link', { name: 'Download the file (PDF)' });
    expect(file.getAttribute('href')).toBe(
      `/admin-api/people/${PERSON_ID}/prior-learning/${ID}/file`,
    );
  });

  it('takes no room while there is none, and says when it cannot be read', async () => {
    answer({ ok: true, data: given });
    expect(await load()).toEqual({ kind: 'given', ...given });
    answer({ ok: true, data: { ...given, items: [] } });
    expect(await load()).toBeNull();
    answer({ ok: false, kind: 'not_found' });
    expect(await load()).toBeNull();
    answer({ ok: false, kind: 'unavailable', reason: 'network' });
    expect(await load()).toEqual({ kind: 'problem' });
  });
});
