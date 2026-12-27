import type { LtiTool, LtiToolChange } from '@open-lms/contracts';
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { anLtiTool } from '../../../../../../../test/outside-tools';
import { renderInTheme } from '../../../../../../../test/render';
import { ToolFormDialog } from '../ToolFormDialog';

const api = vi.hoisted(() => ({
  createLtiTool: vi.fn(),
  changeLtiTool: vi.fn(),
  fetchLtiTools: vi.fn(),
}));
vi.mock('../../../../../../_api/lti-tools', () => api);
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
// The real actions, without the server around them.
vi.mock('../../_actions/actions', async () => {
  const tools = await import('../../_actions/tools');
  return { addToolAction: tools.addTool, changeToolAction: tools.changeTool };
});

const typed = {
  name: 'Practice coach',
  loginUrl: 'https://tool.example.org/login',
  targetLinkUri: 'https://tool.example.org/launch',
};
const theirs = anLtiTool({
  ...typed,
  name: 'Theirs now',
  redirectUris: [typed.targetLinkUri],
  custom: { course: 'intro' },
  key: { kind: 'jwks_url', url: 'https://tool.example.org/jwks' },
});
const changes = {
  pending: false,
  said: null,
  say: vi.fn(),
  run: <T,>(send: () => Promise<T>) => send().catch(() => null),
};

const dialog = () => within(screen.getByRole('dialog'));
const field = (name: string) => dialog().getByRole<HTMLInputElement>('textbox', { name });
const box = (name: RegExp) => dialog().getByRole<HTMLInputElement>('checkbox', { name });
const press = (name: string) => userEvent.click(dialog().getByRole('button', { name }));

/** The first try gets no answer; the second finds the tool as someone else has left it. */
async function retried(found = theirs, tick: readonly RegExp[] = []): Promise<void> {
  api.createLtiTool
    .mockResolvedValueOnce({ ok: false, kind: 'unavailable', reason: 'network' })
    .mockResolvedValue({ ok: true, data: found });
  // A change of the ticks reads them again first.
  api.fetchLtiTools.mockResolvedValue({ ok: true, data: { items: [found] } });
  renderInTheme(
    <ToolFormDialog open tool={null} sharesPersonData changes={changes} onClose={vi.fn()} />,
  );
  await userEvent.type(field('Name'), typed.name);
  await userEvent.type(field('Login address'), typed.loginUrl);
  await userEvent.type(field('Launch address'), typed.targetLinkUri);
  await userEvent.type(field('Key address'), 'https://tool.example.org/jwks');
  for (const name of tick) {
    await userEvent.click(box(name));
  }
  await press('Add tool');
  await press('Add tool');
}

beforeEach(() => {
  vi.resetAllMocks();
  // jsdom has no layout, so nothing to scroll.
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

describe('a tool that someone else changed after the answer to adding it was lost', () => {
  it('does not say it is added: the form keeps what was typed and takes the rest', async () => {
    await retried();

    expect(field('Name').value).toBe(typed.name);
    expect(field('Custom parameters').value).toBe('course=intro');
    expect(dialog().getByRole('alert').textContent).toMatch(
      /changed since you added it.*Name \(theirs: Theirs now\).*save again/,
    );
  });

  it('sends only what was typed, as a change of that tool', async () => {
    api.changeLtiTool.mockResolvedValue({ ok: true, data: { ...theirs, name: typed.name } });
    await retried();
    await press('Save');

    expect(api.changeLtiTool.mock.calls).toEqual([[theirs.id, { name: typed.name }]]);
  });
});

describe('the ticks for personal data of a tool that someone else changed', () => {
  const EMAIL = /^Email address/;
  const ROLE = /^Role/;
  const stored = (allowedFields: LtiTool['allowedFields']) => ({
    ...theirs,
    name: typed.name,
    allowedFields,
  });
  const sentChange = () => api.changeLtiTool.mock.calls.map(([, body]) => body as LtiToolChange);

  beforeEach(() => api.changeLtiTool.mockResolvedValue({ ok: true, data: theirs }));

  it('leaves a tick they took away unticked, says so, and does not send it back', async () => {
    await retried(stored([]), [EMAIL]);

    expect(box(EMAIL).checked).toBe(false);
    expect(dialog().getByRole('alert').textContent).toMatch(
      /ticks for personal data.*as they are now/,
    );
    await press('Save');
    expect(sentChange().filter((change) => change.allowedFields)).toEqual([]);
  });

  it('keeps a tick they added', async () => {
    await retried(stored(['email', 'roles']), [EMAIL]);

    expect(box(ROLE).checked).toBe(true);
    expect(box(EMAIL).checked).toBe(true);
    expect(dialog().getByRole('alert').textContent).toMatch(/ticks for personal data/);
  });

  it('sends a tick only when it is made again, and names none that were as typed', async () => {
    await retried(stored([]), [EMAIL]);
    await userEvent.click(box(EMAIL));
    await press('Save');
    expect(sentChange()).toEqual([expect.objectContaining({ allowedFields: ['email'] })]);
  });

  it('says nothing of the ticks when they are as they were typed', async () => {
    await retried({ ...theirs, allowedFields: ['email'] }, [EMAIL]);

    expect(dialog().getByRole('alert').textContent).not.toMatch(/ticks/);
  });
});
