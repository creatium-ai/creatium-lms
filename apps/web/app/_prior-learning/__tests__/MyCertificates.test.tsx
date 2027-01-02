import type { PriorLearning } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { navigation, resetNavigation } from '../../../test/next-navigation';
import { renderInTheme } from '../../../test/render';
import { withLook } from '../../(learner)/_themes/_shared/look';
import { PriorLearning as Shared } from '../../(learner)/_themes/_shared/PriorLearning';
import { PriorLearning as InPaper } from '../../(learner)/_themes/paper/parts';
import { LOOK } from '../../(learner)/_themes/studio/look';
import { addPriorLearningAction, removePriorLearningAction } from '../actions';

/** The Room look shows it as a part of what comes from the company. */
const InStudio = withLook(LOOK, Shared);

vi.mock('../actions', () => ({
  addPriorLearningAction: vi.fn(),
  removePriorLearningAction: vi.fn(),
}));
vi.mock(
  'next/navigation',
  async () => (await import('../../../test/next-navigation')).navigationMock,
);

const ID = '11111111-1111-4111-8111-111111111111';
const certificate = (changes: Partial<PriorLearning> = {}): PriorLearning => ({
  id: ID,
  title: 'First aid',
  issuer: 'Harbor Training School',
  issuedOn: '2026-03-01',
  expiresOn: null,
  link: 'https://example.org/c/1',
  file: null,
  state: 'waiting',
  reason: null,
  reviewedBy: null,
  reviewedAt: null,
  addedAt: '2026-12-15T09:00:00.000Z',
  revision: 1,
  ...changes,
});
const PDF = new File(['%PDF-1.7 %%EOF'], 'first-aid.pdf', { type: 'application/pdf' });

const add = vi.mocked(addPriorLearningAction);
const remove = vi.mocked(removePriorLearningAction);
const send = vi.fn<typeof fetch>();
const actor = userEvent.setup();
const press = (name: string | RegExp, within_ = screen.getByRole('dialog')) =>
  actor.click(within(within_).getByRole('button', { name }));
const write = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const choose = () => {
  const input = document.querySelector('input[type=file]');
  fireEvent.change(input as HTMLInputElement, { target: { files: [PDF] } });
};

beforeEach(() => {
  resetNavigation('/settings');
  [add, remove, send].forEach((mock) => mock.mockReset());
  vi.stubGlobal('fetch', send);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function fillIn() {
  await actor.click(screen.getByRole('button', { name: 'Add a certificate' }));
  write(/^Certificate/, 'First aid');
  write(/^From/, 'Harbor Training School');
  write(/^Date/, '2026-03-01');
}

describe.each([
  ['paper', InPaper],
  ['studio', InStudio],
])('learning from elsewhere in %s', (_where, Card) => {
  it('says what it is, and what came of each', () => {
    renderInTheme(
      <Card items={[certificate({ state: 'declined', reviewedBy: 'Ana Ruiz', reason: 'Old' })]} />,
    );
    const card = screen.getByRole('region', { name: 'Learning from elsewhere' });
    expect(card.textContent).toContain('They do not change your skill levels.');
    expect(within(card).getByRole('listitem').textContent).toContain('Declined by Ana Ruiz');
  });

  it('says so when it could not be loaded, and offers nothing', () => {
    renderInTheme(<Card items="failed" />);
    expect(screen.getByRole('status').textContent).toMatch(/could not be loaded/);
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('adding one', () => {
  it('needs a link or a file', async () => {
    renderInTheme(<InPaper items={[]} />);
    await fillIn();
    await press('Save');
    expect(screen.getByText('Add a link or a file.')).toBeTruthy();
    expect(add).not.toHaveBeenCalled();
  });

  it('sends it, and then its file', async () => {
    add.mockResolvedValue({ kind: 'saved', id: ID });
    send.mockResolvedValue(Response.json({ type: 'application/pdf' }));
    renderInTheme(<InPaper items={[]} />);
    await fillIn();
    choose();
    await press('Save');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(add).toHaveBeenCalledWith({
      title: 'First aid',
      issuer: 'Harbor Training School',
      issuedOn: '2026-03-01',
      expiresOn: null,
      link: null,
    });
    const [address, call] = send.mock.calls[0]!;
    expect(address).toBe(`/learner-api/me/prior-learning/${ID}/file`);
    expect(call).toMatchObject({ method: 'PUT', body: PDF });
    expect(navigation.refresh).toHaveBeenCalled();
  });

  it('opens the new one when only its file was refused, to send another', async () => {
    add.mockResolvedValue({ kind: 'saved', id: ID });
    send.mockResolvedValue(Response.json({ error: { code: 'unsupported_file' } }, { status: 415 }));
    const { rerender } = renderInTheme(<InPaper items={[]} />);
    await fillIn();
    choose();
    await press('Save');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    rerender(<InPaper items={[certificate({ link: null })]} />);
    const dialog = screen.getByRole('dialog', { name: 'First aid' });
    expect(within(dialog).getByRole('alert').textContent).toBe('Choose a PDF, PNG or JPEG file.');
    expect(within(dialog).getByRole('button', { name: 'Save file' })).toBeTruthy();
  });

  it('keeps what was written when it is not saved', async () => {
    add.mockResolvedValue({ kind: 'full' });
    renderInTheme(<InPaper items={[]} />);
    await fillIn();
    write(/^Link/, 'https://example.org/c/1');
    await press('Save');
    expect((await screen.findByRole('alert')).textContent).toMatch(/up to 50 certificates/);
    expect(screen.getByDisplayValue('First aid')).toBeTruthy();
    expect(send).not.toHaveBeenCalled();
  });
});

describe('an own one', () => {
  const open = (changes: Partial<PriorLearning>) => {
    renderInTheme(<InPaper items={[certificate(changes)]} />);
    return actor.click(screen.getByRole('button', { name: /^Open/ }));
  };

  it('is removed after a question', async () => {
    remove.mockResolvedValue('removed');
    await open({});
    await press('Remove');
    await press('Remove', screen.getByRole('alertdialog'));
    expect(remove).toHaveBeenCalledWith(ID);
    await waitFor(() => expect(navigation.refresh).toHaveBeenCalled());
  });

  it('stays as it is once it was accepted', async () => {
    await open({ state: 'accepted', file: { type: 'application/pdf', bytes: 20 } });
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.queryByRole('button', { name: 'Remove' })).toBeNull();
    expect(dialog.queryByRole('button', { name: 'Save file' })).toBeNull();
    const link = dialog.getByRole('link', { name: 'Download the file (PDF)' });
    expect(link.getAttribute('href')).toBe(`/learner-api/me/prior-learning/${ID}/file`);
  });
});
