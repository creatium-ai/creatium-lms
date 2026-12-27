import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { anLtiTool } from '../../../../../../../test/outside-tools';
import { renderInTheme } from '../../../../../../../test/render';
import { ToolFormDialog } from '../ToolFormDialog';

const api = vi.hoisted(() => ({ createLtiTool: vi.fn(), changeLtiTool: vi.fn() }));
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
const press = (name: string) => userEvent.click(dialog().getByRole('button', { name }));

/** The first try gets no answer; the second finds the tool as someone else has left it. */
async function retried(): Promise<void> {
  api.createLtiTool
    .mockResolvedValueOnce({ ok: false, kind: 'unavailable', reason: 'network' })
    .mockResolvedValue({ ok: true, data: theirs });
  renderInTheme(
    <ToolFormDialog open tool={null} sharesPersonData changes={changes} onClose={vi.fn()} />,
  );
  await userEvent.type(field('Name'), typed.name);
  await userEvent.type(field('Login address'), typed.loginUrl);
  await userEvent.type(field('Launch address'), typed.targetLinkUri);
  await userEvent.type(field('Key address'), 'https://tool.example.org/jwks');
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
