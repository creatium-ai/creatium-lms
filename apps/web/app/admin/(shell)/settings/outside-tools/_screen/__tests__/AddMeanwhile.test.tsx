import type { LtiTool, LtiToolChange } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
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

async function fillNewTool(): Promise<void> {
  renderInTheme(
    <ToolFormDialog open tool={null} sharesPersonData changes={changes} onClose={vi.fn()} />,
  );
  await userEvent.type(field('Name'), typed.name);
  await userEvent.type(field('Login address'), typed.loginUrl);
  await userEvent.type(field('Launch address'), typed.targetLinkUri);
  await userEvent.type(field('Key address'), 'https://tool.example.org/jwks');
}

/** The first try gets no answer; the second finds the tool as someone else has left it. */
async function retried(found = theirs, tick: readonly RegExp[] = []): Promise<void> {
  api.createLtiTool
    .mockResolvedValueOnce({ ok: false, kind: 'unavailable', reason: 'network' })
    .mockResolvedValue({ ok: true, data: found });
  // A change of the ticks reads them again first.
  api.fetchLtiTools.mockResolvedValue({ ok: true, data: { items: [found] } });
  await fillNewTool();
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

it('starts a fresh add only after the retry definitively finds the old tool gone', async () => {
  api.createLtiTool
    .mockResolvedValueOnce({ ok: false, kind: 'unavailable', reason: 'network' })
    .mockResolvedValueOnce({ ok: false, kind: 'conflict' })
    .mockResolvedValueOnce({ ok: true, data: { ...theirs, name: typed.name, custom: {} } });
  await fillNewTool();
  await press('Add tool');
  await press('Add tool');

  expect(api.createLtiTool).toHaveBeenCalledTimes(2);
  expect(field('Name').value).toBe(typed.name);
  await press('Add tool');
  const keys = api.createLtiTool.mock.calls.map(([input]) => input.addKey);
  expect(keys[0]).toBe(keys[1]);
  expect(keys[2]).not.toBe(keys[1]);
  expect(dialog().getByRole('group', { name: /Our addresses/ })).toBeTruthy();
});

describe('a tool that someone else changed after the answer to adding it was lost', () => {
  it('does not say it is added: the form keeps what was typed and takes the rest', async () => {
    await retried();

    expect(field('Name').value).toBe(typed.name);
    expect(field('Custom parameters').value).toBe('course=intro');
    expect(dialog().getByRole('alert').textContent).toMatch(
      /added before and is not as in your form.*Name \(now: Theirs now\).*save again/,
    );
    expect(dialog().getByRole('alert').textContent).not.toMatch(/someone|somebody|their changes/i);
  });

  it('sends only what was typed, as a change of that tool', async () => {
    api.changeLtiTool.mockResolvedValue({ ok: true, data: { ...theirs, name: typed.name } });
    await retried();
    await press('Save');

    expect(api.changeLtiTool.mock.calls).toEqual([
      [theirs.id, { name: typed.name, was: { name: theirs.name } }],
    ]);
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

describe('a pasted key that was changed here between two tries', () => {
  const stored = anLtiTool({
    ...theirs,
    name: typed.name,
    custom: {},
    key: { kind: 'public_key', key: { kty: 'RSA', n: 'first', e: 'AQAB' } },
  });

  const first = JSON.stringify({ kty: 'RSA', n: 'first', e: 'AQAB' });
  async function pasted(second: string, rejected = false): Promise<void> {
    const answer = rejected
      ? { ok: false, kind: 'invalid', paths: ['key.key'] }
      : { ok: false, kind: 'unavailable', reason: 'network' };
    api.createLtiTool.mockResolvedValueOnce(answer).mockResolvedValue({ ok: true, data: stored });
    renderInTheme(
      <ToolFormDialog open tool={null} sharesPersonData changes={changes} onClose={vi.fn()} />,
    );
    await userEvent.type(field('Name'), typed.name);
    await userEvent.type(field('Login address'), typed.loginUrl);
    await userEvent.type(field('Launch address'), typed.targetLinkUri);
    await userEvent.click(dialog().getByRole('radio', { name: /^Pasted here/ }));
    fireEvent.change(field('Public key'), { target: { value: rejected ? 'bad' : first } });
    await press('Add tool');
    await userEvent.clear(field('Public key'));
    fireEvent.change(field('Public key'), { target: { value: second } });
    await press('Add tool');
  }

  it('does not say it is added, as the two cannot be compared', async () => {
    await pasted('the second key');

    expect(dialog().getByRole('alert').textContent).toMatch(/pasted key cannot be compared/);
    expect(field('Public key').value).toBe('the second key');
  });

  it('says it is added when the same key was sent both times', async () => {
    await pasted(first);

    expect(dialog().queryByText(/pasted key cannot be compared/)).toBeNull();
    expect(dialog().getByRole('group', { name: /Our addresses/ })).toBeTruthy();
  });

  it('shows the connection details after a rejected key is corrected', async () => {
    await pasted(first, true);
    expect(dialog().getByRole('group', { name: /Our addresses/ })).toBeTruthy();
  });
});
