import type { WebhookDelivery } from '@open-lms/contracts';
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetNavigation } from '../../../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../../../test/render';
import type { ShellEntry } from '../../../../../_ui/shell-model';
import {
  addWebhookAction,
  changeWebhookAction,
  removeWebhookAction,
  renewSecretAction,
  testWebhookAction,
} from '../../_actions';
import * as C from '../../_copy';
import type { ShownWebhook, WebhooksView } from '../../_state/load';
import { WebhooksScreen } from '../WebhooksScreen';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_actions', () => ({
  addWebhookAction: vi.fn(),
  changeWebhookAction: vi.fn(),
  removeWebhookAction: vi.fn(),
  renewSecretAction: vi.fn(),
  testWebhookAction: vi.fn(),
}));

const HOST = 'hooks.example.test';
const HOOK = {
  id: '11111111-1111-4111-8111-111111111111',
  url: `https://${HOST}/lms`,
  events: ['person.enrolled' as const],
  createdAt: '2026-12-31T08:00:00.000Z',
  revision: 3,
};
const SENT: WebhookDelivery = {
  ...{ id: '22222222-2222-4222-8222-222222222222', event: 'person.enrolled' },
  ...{ courseTitle: 'Fire safety', state: 'sent', tries: 1, httpStatus: 200, failure: null },
  ...{ happenedAt: '2026-12-31T09:00:00.000Z', nextTryAt: null },
};
const LATER: WebhookDelivery = {
  ...SENT,
  ...{ id: '33333333-3333-4333-8333-333333333333', state: 'waiting', failure: 'REFUSED' },
  ...{ httpStatus: 503, nextTryAt: '2026-12-31T09:05:00.000Z' },
};
const SECRET = 'whsec_made_up_for_this_test';
const ENTRY = { key: 'webhooks', label: 'Webhooks', path: C.WEBHOOKS_PATH } as ShellEntry;
const NO_CHOICES = { tools: [], directory: false };
const actor = userEvent.setup();
const show = (view: Partial<Extract<WebhooksView, { items: unknown }>> = {}) =>
  renderInTheme(
    <WebhooksScreen
      entry={ENTRY}
      view={{ items: [], needsKey: false, choices: NO_CHOICES, ...view }}
    />,
  );
const one = (more: Partial<ShownWebhook> = {}) => ({
  items: [{ webhook: HOOK, deliveries: [LATER, SENT], ...more }],
});
const press = (name: string) => actor.click(screen.getByRole('button', { name }));
const box = (name: string) => screen.getByRole<HTMLInputElement>('checkbox', { name });
const address = () => screen.getByRole('textbox', { name: C.ADD.label });

beforeEach(() => {
  vi.resetAllMocks();
  resetNavigation();
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

describe('adding a webhook', () => {
  it('shows the secret once, and not again', async () => {
    vi.mocked(addWebhookAction).mockResolvedValue({ kind: 'added', secret: SECRET });
    show();
    expect(screen.getByText(C.EMPTY.title)).toBeTruthy();
    await press(C.ADD.open);
    await actor.type(address(), HOOK.url);
    await actor.click(box(C.EVENT_LABELS['certificate.given']));
    await press(C.ADD.submit);
    expect(addWebhookAction).toHaveBeenCalledWith({
      url: HOOK.url,
      events: ['person.enrolled', 'course.completed'],
    });
    expect(screen.getByText(SECRET)).toBeTruthy();
    await actor.keyboard('{Escape}');
    expect(screen.getByText(SECRET)).toBeTruthy();
    await press(C.SECRET.close);
    await press(C.ADD.open);
    expect(screen.queryByText(SECRET)).toBeNull();
    expect(address()).toHaveProperty('value', '');
  });

  it('says what is wrong in the dialog, and keeps what was typed', async () => {
    vi.mocked(addWebhookAction)
      .mockResolvedValueOnce({ kind: 'invalid', message: C.ADD.notReached })
      .mockResolvedValueOnce({ kind: 'refused', reason: 'duplicate', requestId: null });
    show();
    await press(C.ADD.open);
    await actor.type(address(), 'https://10.0.0.1/');
    await press(C.ADD.submit);
    expect(screen.getByText(C.ADD.notReached)).toBeTruthy();
    await press(C.ADD.submit);
    expect(within(screen.getByRole('dialog')).getByRole('alert').textContent).toContain('already');
    expect(address()).toHaveProperty('value', 'https://10.0.0.1/');
  });

  it('can belong to an outside tool, which is asked only when there is one', async () => {
    vi.mocked(addWebhookAction).mockResolvedValue({ kind: 'added', secret: SECRET });
    show();
    await press(C.ADD.open);
    expect(screen.queryByRole('combobox', { name: C.IDS.label })).toBeNull();
    cleanup();
    const tool = { id: HOOK.id, name: 'Typing practice' };
    show({ choices: { tools: [tool], directory: false } });
    await press(C.ADD.open);
    await actor.type(address(), HOOK.url);
    await actor.click(screen.getByRole('combobox', { name: C.IDS.label }));
    await actor.click(screen.getByRole('option', { name: tool.name }));
    await press(C.ADD.submit);
    expect(addWebhookAction).toHaveBeenCalledWith(expect.objectContaining({ toolId: tool.id }));
  });

  it('says what it means to be the system that manages the people', async () => {
    vi.mocked(addWebhookAction).mockResolvedValue({ kind: 'added', secret: SECRET });
    show({ choices: { tools: [], directory: true } });
    await press(C.ADD.open);
    await actor.type(address(), HOOK.url);
    const ids = screen.getByRole('combobox', { name: C.IDS.label });
    expect(ids.textContent).toContain(C.IDS.own);
    await actor.click(ids);
    await actor.click(screen.getByRole('option', { name: C.IDS.directory }));
    expect(screen.getByText(C.IDS.warning)).toBeTruthy();
    await press(C.ADD.submit);
    expect(addWebhookAction).toHaveBeenCalledWith(expect.objectContaining({ directoryIds: true }));
  });

  it('is not sent with nothing to tell', async () => {
    show();
    await press(C.ADD.open);
    for (const name of ['Person enrolled', 'Course completed', 'Certificate given']) {
      await actor.click(box(name));
    }
    expect(screen.getByText(C.NO_EVENTS)).toBeTruthy();
    expect(screen.getByRole('button', { name: C.ADD.submit })).toHaveProperty('disabled', true);
  });

  it('is not offered without a key, or when the list is full', () => {
    show({ needsKey: true });
    expect(screen.getByText(C.NEEDS_KEY)).toBeTruthy();
    expect(screen.queryByRole('button', { name: C.ADD.open })).toBeNull();
    cleanup();
    const items = Array.from({ length: 5 }, (_, id) => ({
      webhook: { ...HOOK, id: String(id) },
      deliveries: [],
    }));
    show({ items });
    expect(screen.getByText(C.FULL)).toBeTruthy();
    expect(screen.queryByRole('button', { name: C.ADD.open })).toBeNull();
  });
});

describe('a webhook', () => {
  it('shows how its last messages went', () => {
    show(one());
    const rows = within(screen.getByRole('list', { name: `${C.LAST}: ${HOST}` }));
    const [later, sent] = rows.getAllByRole('listitem').map((row) => row.textContent);
    expect(later).toContain('Will be tried again. The other system refused it (503)');
    expect(sent).toContain('Person enrolled: Fire safety');
    expect(sent).toContain('Arrived');
  });

  it('says whose ids for people it uses', () => {
    show(one({ toolName: 'Typing practice' }));
    expect(screen.getByText(C.sameIds('Typing practice'))).toBeTruthy();
    cleanup();
    show(one({ webhook: { ...HOOK, directoryIds: true } }));
    expect(screen.getByText(C.sameIds(C.DIRECTORY))).toBeTruthy();
    expect(screen.getByText(C.DIRECTORY_OFF)).toBeTruthy();
  });

  it('says when nothing was sent, and when that is not known', () => {
    show(one({ deliveries: [] }));
    expect(screen.getByText(C.NOTHING_SENT)).toBeTruthy();
    cleanup();
    show(one({ deliveries: null, webhook: { ...HOOK, secretLost: true } }));
    expect(screen.getByText(C.NOT_LOADED)).toBeTruthy();
    expect(screen.getByText(C.SECRET_LOST)).toBeTruthy();
  });

  it('says that an add-on is stopped, and offers no test of it', () => {
    show(one({ webhook: { ...HOOK, stopped: true } }));
    expect(screen.getByText(C.ADDON_OFF)).toBeTruthy();
    expect(screen.queryByRole('button', { name: C.withHost(C.TEST.open, HOOK.url) })).toBeNull();
  });

  it('says how a test went', async () => {
    const failed: WebhookDelivery = { ...SENT, event: 'test', state: 'failed', httpStatus: null };
    vi.mocked(testWebhookAction)
      .mockResolvedValueOnce({ kind: 'tested', delivery: SENT })
      .mockResolvedValueOnce({ kind: 'tested', delivery: { ...failed, failure: 'NO_ANSWER' } });
    show(one());
    await press(`${C.TEST.open}: ${HOST}`);
    expect(screen.getAllByText(C.TEST.arrived).length).toBeGreaterThan(0);
    await press(`${C.TEST.open}: ${HOST}`);
    expect(screen.getByRole('alert').textContent).toContain(
      'did not arrive. This address cannot be reached from the internet.',
    );
  });

  it('sends the revision it had with a change, and says when somebody else was first', async () => {
    vi.mocked(changeWebhookAction).mockResolvedValue({
      ...{ kind: 'refused', reason: 'moved', requestId: null },
    });
    show(one());
    await press(`${C.CHANGE.open}: ${HOST}`);
    await actor.click(box('Course completed'));
    await press(C.CHANGE.submit);
    expect(changeWebhookAction).toHaveBeenCalledWith(HOOK.id, {
      events: ['person.enrolled', 'course.completed'],
      revision: 3,
    });
    expect(screen.getByRole('alert').textContent).toContain('Someone else changed this webhook');
  });

  it('gets a new secret after a question, and shows it once', async () => {
    vi.mocked(renewSecretAction).mockResolvedValue({ kind: 'renewed', secret: SECRET });
    show(one());
    await press(`${C.RENEW.open}: ${HOST}`);
    expect(screen.getByText(C.RENEW.text)).toBeTruthy();
    expect(screen.queryByText(C.RENEW.again)).toBeNull();
    await press(C.RENEW.submit);
    expect(renewSecretAction).toHaveBeenCalledWith(HOOK.id, { revision: 3 });
    expect(screen.getByText(SECRET)).toBeTruthy();
    await actor.keyboard('{Escape}');
    expect(screen.getByText(SECRET)).toBeTruthy();
    await press(C.SECRET.close);
    expect(screen.queryByText(SECRET)).toBeNull();
    expect(screen.getAllByText(C.RENEW.done).length).toBeGreaterThan(0);
  });

  it('says when the old secret still signs, and that one more change ends it', async () => {
    show(one({ webhook: { ...HOOK, oldSecretUntil: '2027-01-02T10:00:00.000Z' } }));
    expect(screen.getByText(new RegExp(C.OLD_SECRET))).toBeTruthy();
    await press(`${C.RENEW.open}: ${HOST}`);
    expect(screen.getByText(C.RENEW.again)).toBeTruthy();
  });

  it('gets no new secret when somebody else was first', async () => {
    vi.mocked(renewSecretAction).mockResolvedValue({
      ...{ kind: 'refused', reason: 'moved', requestId: null },
    });
    show(one());
    await press(`${C.RENEW.open}: ${HOST}`);
    await press(C.RENEW.submit);
    expect(screen.getByRole('alert').textContent).toContain('Someone else changed this webhook');
  });

  it('is removed only after a question', async () => {
    vi.mocked(removeWebhookAction).mockResolvedValue({ kind: 'removed' });
    show(one());
    await press(`${C.REMOVE.open}: ${HOST}`);
    expect(removeWebhookAction).not.toHaveBeenCalled();
    await press(C.REMOVE.confirm);
    expect(removeWebhookAction).toHaveBeenCalledWith(HOOK.id);
    expect(screen.getAllByText(C.REMOVE.done).length).toBeGreaterThan(0);
  });
});
