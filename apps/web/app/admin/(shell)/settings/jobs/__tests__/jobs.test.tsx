import { JOB_LABELS, MOVE_FINISHING_MESSAGE, type BackgroundJob } from '@open-lms/contracts';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { lesserAdmin, personWith } from '../../../../../../test/me';
import { request, resetRequest } from '../../../../../../test/next-headers';
import { navigation } from '../../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../../test/render';
import { loadMe } from '../../../../../_api/me';
import { ACCESS_TOKEN_COOKIE } from '../../../../../_auth/session';
import { menuFor } from '../../../../_menu/access';
import { entriesOf } from '../../../../_menu/menu';
import { askAgain } from '../actions';
import { Jobs } from '../Jobs';
import Page from '../page';
import { when } from '../when';

vi.mock(
  'next/headers',
  async () => (await import('../../../../../../test/next-headers')).headersMock,
);
vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../../../_policies/open-policy', () => ({ openPolicy: async () => null }));

const base = 'https://api.example.test';
const api = base + '/admin/jobs';
const runId = crypto.randomUUID();
const send = vi.fn<typeof fetch>();
const owner = personWith('it_admin');
const failed = 'failed';
const mail = 'mail';
const neverRan = 'never';
const pending = 'Will run again shortly';
const healthy = 'Everything is working.';
const buttonRole = 'button';
const tryAgain = { name: 'Try again for Outgoing email' };
const button = () => screen.queryByRole(buttonRole, tryAgain);
const rowText = () => screen.getAllByRole('listitem').map((row) => row.textContent);
const fiveMinutesAgo = new Date(Date.now() - 300_000).toISOString();

function job(key: BackgroundJob['job'], outcome: BackgroundJob['outcome']): BackgroundJob {
  const never = outcome === neverRan;
  return {
    job: key,
    name: JOB_LABELS[key],
    outcome,
    runId: never ? null : runId,
    startedAt: never ? null : fiveMinutesAgo,
    finishedAt: null,
    lastSuccess: outcome === 'worked' ? fiveMinutesAgo : null,
    failures: outcome === failed ? 2 : 0,
    errorCode: null,
    canRetry: outcome === failed || outcome === 'stopped',
    retryRequested: false,
  };
}

const failedMail = job(mail, failed);
async function open(...items: BackgroundJob[]) {
  send.mockResolvedValueOnce(Response.json({ items }));
  renderInTheme(await Page());
}

beforeEach(() => {
  resetRequest();
  request.cookies[ACCESS_TOKEN_COOKIE] = 'test-session';
  vi.stubEnv('API_BASE_URL', base);
  vi.stubGlobal('fetch', send.mockReset());
  vi.mocked(loadMe).mockResolvedValue({ kind: 'ok', me: owner });
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it('puts failures and stops first and only offers eligible retries', async () => {
  await open(
    job('lesson-pages', 'worked'),
    job('old-mail', 'stopped'),
    failedMail,
    job('notifications', 'running'),
    job('package-files', neverRan),
    { ...job('video-files', failed), canRetry: false },
  );
  expect(rowText()).toEqual([
    'Old emailsStopped, started 5 minutes agoTry again',
    'Outgoing emailFailed 5 minutes ago (2 failures)Try again',
    'Old videosFailed 5 minutes ago (2 failures)',
    'Deleted course and lesson cleanupWorked 5 minutes ago',
    'Learner notificationsRunning for 5 minutes',
    'Old course filesNever ran',
  ]);
  expect(screen.queryByText(healthy)).toBeNull();
  expect(screen.getAllByRole(buttonRole)).toHaveLength(2);
});

const blocked = { ...job('company-import', failed), importBlocked: true as const, canRetry: false };

it('asks for the newest results every minute', async () => {
  vi.useFakeTimers();
  try {
    await open(job('notifications', 'running'));
    expect(navigation.refresh).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(60_000));
    expect(navigation.refresh).toHaveBeenCalledTimes(1);
  } finally {
    vi.useRealTimers();
  }
});

it('stops when nobody uses the page, and reads at once when they are back', async () => {
  vi.useFakeTimers();
  const pass = (minutes: number) => act(() => void vi.advanceTimersByTime(minutes * 60_000));
  const seen = vi.spyOn(document, 'visibilityState', 'get');
  try {
    renderInTheme(<Jobs items={[failedMail]} />);
    navigation.refresh.mockClear();
    pass(30);
    expect(navigation.refresh).toHaveBeenCalledTimes(4);
    fireEvent.pointerMove(document.body);
    fireEvent.keyDown(document.body);
    expect(navigation.refresh).toHaveBeenCalledTimes(5);
    pass(1);
    expect(navigation.refresh).toHaveBeenCalledTimes(6);
    seen.mockReturnValue('hidden');
    fireEvent(document, new Event('visibilitychange'));
    pass(3);
    expect(navigation.refresh).toHaveBeenCalledTimes(6);
    seen.mockReturnValue('visible');
    fireEvent(document, new Event('visibilitychange'));
    expect(navigation.refresh).toHaveBeenCalledTimes(7);
  } finally {
    seen.mockRestore();
    vi.useRealTimers();
  }
});

it('keeps the last results and the focus when a read fails', async () => {
  const { rerender } = renderInTheme(<Jobs items={[failedMail]} />);
  await userEvent.tab();
  rerender(<Jobs items={null} />);
  expect(screen.getByRole('alert').textContent).toMatch(/These are the last ones/);
  expect(document.activeElement).toBe(button());
  rerender(<Jobs items={[job(mail, 'worked')]} />);
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByText(healthy)).toBeTruthy();
});

it('says that a retry has to wait for a company move, and keeps the button', async () => {
  await open(failedMail);
  const error = { code: 'move_finishing', message: MOVE_FINISHING_MESSAGE };
  send.mockResolvedValueOnce(Response.json({ error }, { status: 409 }));
  await userEvent.click(button()!);
  expect(await screen.findByText(MOVE_FINISHING_MESSAGE)).toBeTruthy();
  expect(button()).toBeTruthy();
});

it('keeps asking after a read that failed', async () => {
  vi.useFakeTimers();
  try {
    send.mockRejectedValueOnce(new Error('offline'));
    renderInTheme(await Page());
    expect(screen.getByRole('alert').textContent).toMatch(/Could not load/);
    navigation.refresh.mockClear();
    act(() => void vi.advanceTimersByTime(120_000));
    expect(navigation.refresh).toHaveBeenCalledTimes(2);
  } finally {
    vi.useRealTimers();
  }
});

it('shows that a worker is off after the last result', async () => {
  await open({ ...failedMail, canRetry: false, turnedOff: true });
  expect(rowText()).toEqual(['Outgoing emailFailed 5 minutes ago (2 failures)Turned off']);
  expect(button()).toBeNull();
});

it.each([false, true])(
  'returns focus to Try again after a refresh (new run: %s)',
  async (newRun) => {
    const { rerender } = renderInTheme(<Jobs items={[failedMail]} />);
    send.mockResolvedValueOnce(Response.json({ result: 'requested' }));
    const user = userEvent.setup();
    await user.tab();
    await user.keyboard('{Enter}');
    const receipt = await screen.findByText(pending);
    expect(document.activeElement).toBe(receipt);
    // The same results drawn again change nothing.
    rerender(<Jobs items={[failedMail]} />);
    expect(button()).toBeNull();
    if (newRun) {
      rerender(<Jobs items={[{ ...failedMail, retryRequested: true, canRetry: false }]} />);
      expect(document.activeElement).toBe(receipt);
    }
    const next = newRun ? crypto.randomUUID() : failedMail.runId;
    rerender(<Jobs items={[{ ...failedMail, runId: next }]} />);
    expect(button()).toBeTruthy();
    expect(screen.queryByText(pending)).toBeNull();
    expect(document.activeElement).toBe(button());
  },
);

it('keeps focus on another job when the retry message clears', async () => {
  const other = job('notifications', failed);
  const { rerender } = renderInTheme(<Jobs items={[failedMail, other]} />);
  send.mockResolvedValueOnce(Response.json({ result: 'requested' }));
  await userEvent.click(button()!);
  const receipt = await screen.findByText(pending);
  rerender(<Jobs items={[{ ...failedMail, retryRequested: true, canRetry: false }, other]} />);
  expect(document.activeElement).toBe(receipt);
  const moved = screen.getByRole(buttonRole, { name: `Try again for ${JOB_LABELS.notifications}` });
  moved.focus();
  rerender(<Jobs items={[{ ...failedMail }, other]} />);
  expect(button()).toBeTruthy();
  expect(document.activeElement).toBe(moved);
});

it('ignores a late retry receipt when a newer run has already failed', async () => {
  const { rerender } = renderInTheme(<Jobs items={[failedMail]} />);
  const old = Promise.withResolvers<Response>();
  send.mockReturnValueOnce(old.promise);
  await userEvent.click(button()!);
  const newer = crypto.randomUUID();
  rerender(<Jobs items={[{ ...failedMail, runId: newer }]} />);
  await act(async () => old.resolve(Response.json({ result: 'requested' })));
  expect(screen.queryByText(pending)).toBeNull();
  send.mockResolvedValueOnce(Response.json({ result: 'requested' }));
  await userEvent.click(button()!);
  expect(send).toHaveBeenLastCalledWith(
    api + '/mail/retry',
    expect.objectContaining({ body: JSON.stringify({ runId: newer }) }),
  );
});

it('keeps a newer retry busy when the previous run returns an error', async () => {
  const { rerender } = renderInTheme(<Jobs items={[failedMail]} />);
  const old = Promise.withResolvers<Response>();
  const current = Promise.withResolvers<Response>();
  send.mockReturnValueOnce(old.promise).mockReturnValueOnce(current.promise);
  await userEvent.click(button()!);
  rerender(<Jobs items={[{ ...failedMail }]} />);
  expect(button()?.getAttribute('aria-busy')).toBe('true');
  rerender(<Jobs items={[{ ...failedMail, runId: crypto.randomUUID() }]} />);
  await userEvent.click(button()!);
  expect(send).toHaveBeenCalledTimes(2);
  await act(async () => old.reject(new Error('offline')));
  expect(button()?.getAttribute('aria-busy')).toBe('true');
  await userEvent.click(button()!);
  expect(send).toHaveBeenCalledTimes(2);
  expect(screen.queryByText(/Could not confirm/)).toBeNull();
  await act(async () => current.resolve(Response.json({ result: 'requested' })));
  expect(await screen.findByText(pending)).toBeTruthy();
});

it('shows an unconfirmed retry after a thrown action and unlocks on refresh', async () => {
  const { rerender } = renderInTheme(<Jobs items={[failedMail]} />);
  vi.mocked(loadMe).mockRejectedValueOnce(new Error('offline'));
  await userEvent.click(button()!);
  expect(await screen.findByText(/Could not confirm/)).toBeTruthy();
  expect(send).not.toHaveBeenCalled();
  rerender(<Jobs items={[{ ...failedMail }]} />);
  expect(document.activeElement).toBe(button());
  send.mockResolvedValueOnce(Response.json({ result: 'requested' }));
  await userEvent.click(button()!);
  expect(await screen.findByText(pending)).toBeTruthy();
});

it('keeps an unconfirmed retry focused through a failed refresh until the job confirms it', async () => {
  const { rerender } = renderInTheme(<Jobs items={[failedMail]} />);
  const user = userEvent.setup();
  send.mockRejectedValueOnce(new Error('lost reply'));
  await user.tab();
  await user.keyboard('{Enter}');
  const status = await screen.findByText(/Could not confirm/);
  expect(document.activeElement).toBe(status);

  rerender(<Jobs items={null} />);
  expect(screen.getByRole('alert').textContent).toMatch(/These are the last ones/);
  expect(screen.getByText(/Could not confirm/)).toBe(status);
  expect(document.activeElement).toBe(status);
  expect(button()).toBeNull();

  rerender(<Jobs items={[{ ...failedMail, canRetry: false, retryRequested: true }]} />);
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByText(pending)).toBe(status);
  expect(document.activeElement).toBe(status);
  expect(button()).toBeNull();
  expect(send).toHaveBeenCalledOnce();
});

it('keeps focus on the button when a newer run has failed, and asks for that one', async () => {
  const { rerender } = renderInTheme(<Jobs items={[failedMail]} />);
  const user = userEvent.setup();
  await user.tab();
  const newer = crypto.randomUUID();
  rerender(<Jobs items={[{ ...failedMail, runId: newer }]} />);
  expect(document.activeElement).toBe(button());
  send.mockResolvedValueOnce(Response.json({ result: 'requested' }));
  await user.keyboard('{Enter}');
  expect(await screen.findByText(pending)).toBeTruthy();
  expect(send).toHaveBeenLastCalledWith(
    api + '/mail/retry',
    expect.objectContaining({ body: JSON.stringify({ runId: newer }) }),
  );
});

it('moves focus from the button to the result of a job that recovered', async () => {
  const other = job('notifications', failed);
  const { rerender } = renderInTheme(<Jobs items={[failedMail, other]} />);
  await userEvent.tab();
  expect(document.activeElement).toBe(button());
  rerender(<Jobs items={[job(mail, 'worked'), other]} />);
  expect(button()).toBeNull();
  expect(document.activeElement?.textContent).toBe('Worked 5 minutes ago');
});

it('takes no focus when a job recovers that the admin was not on', async () => {
  const { rerender } = renderInTheme(<Jobs items={[failedMail]} />);
  rerender(<Jobs items={[job(mail, 'worked')]} />);
  expect(document.activeElement).toBe(document.body);
});

it('says where to resume a blocked import without offering a retry', async () => {
  await open(blocked);
  expect(screen.getByText('Start or resume the company move through the admin API.')).toBeTruthy();
  expect(screen.queryByRole(buttonRole)).toBeNull();
  expect(screen.queryByRole('link')).toBeNull();
});

it('says when everything is working without showing counts or run IDs', async () => {
  await open(job(mail, 'worked'));
  expect(screen.getByText(healthy)).toBeTruthy();
  expect(rowText()).toEqual(['Outgoing emailWorked 5 minutes ago']);
  expect(document.body.textContent).not.toContain(runId);
  expect(send).toHaveBeenCalledWith(api, expect.objectContaining({ method: 'GET' }));
});

it('does not claim a new installation is working before the first run', async () => {
  await open(job(mail, neverRan));
  expect(screen.queryByText(healthy)).toBeNull();
  expect(button()).toBeNull();
});

it('does not claim it is working when the only job that worked is turned off', async () => {
  await open({ ...job(mail, 'worked'), turnedOff: true }, job('notifications', neverRan));
  expect(screen.queryByText(healthy)).toBeNull();
});

it('uses local time for older results today', () => {
  const then = new Date(2026, 5, 9, 9, 12);
  expect(when(then.toISOString(), new Date(2026, 5, 9, 14), failed)).toMatch(/today at 9:12/);
  expect(when(then.toISOString(), new Date(2026, 5, 11, 14), failed)).toMatch(/^9 Jun at 9:12/);
  expect(when(then.toISOString(), new Date(2027, 5, 9, 14), failed)).toMatch(/^9 Jun 2026 at/);
});

it('shows a request already made without a button', async () => {
  await open({ ...failedMail, canRetry: false, retryRequested: true });
  expect(screen.getByText(pending)).toBeTruthy();
  expect(button()).toBeNull();
});

it.each(['requested', 'already_requested'])(
  'announces %s after a keyboard retry',
  async (result) => {
    const user = userEvent.setup();
    await open(failedMail);
    send.mockResolvedValueOnce(Response.json({ result }));
    await user.tab();
    expect(document.activeElement).toBe(button());
    await user.keyboard('{Enter}');
    const status = await screen.findByText(pending);
    expect(status.getAttribute('role')).toBe('status');
    expect(button()).toBeNull();
    expect(document.activeElement).toBe(status);
    expect(send).toHaveBeenLastCalledWith(
      api + '/mail/retry',
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ runId }) }),
    );
  },
);

it('leaves focus where the admin moved it meanwhile', async () => {
  const user = userEvent.setup();
  await open(failedMail, job('notifications', failed));
  let done: (answer: Response) => void = () => undefined;
  send.mockReturnValueOnce(new Promise<Response>((resolve) => (done = resolve)));
  const other = screen.getByRole(buttonRole, { name: `Try again for ${JOB_LABELS.notifications}` });
  await user.click(screen.getByRole(buttonRole, tryAgain));
  other.focus();
  done(Response.json({ result: 'requested' }));
  await screen.findByText(pending);
  expect(document.activeElement).toBe(other);
});

it.each([
  [409, 'job_changed', /This job changed/],
  [403, 'forbidden', /no longer have access/],
  [404, 'not_found', /Could not confirm/],
] as const)('announces a refused retry (%s) without server text', async (status, code, message) => {
  await open(failedMail);
  send.mockResolvedValueOnce(Response.json({ error: { code, message: 'private' } }, { status }));
  await userEvent.click(screen.getByRole(buttonRole, tryAgain));
  expect((await screen.findByText(message)).getAttribute('role')).toBe('status');
  expect(document.body.textContent).not.toContain('private');
  expect(button()).toBeNull();
});

it.each([lesserAdmin(), { ...owner, manyLms: true as const }])(
  'guards the menu, page and action for %s',
  async (me) => {
    vi.mocked(loadMe).mockResolvedValue({ kind: 'ok', me });
    expect(entriesOf(menuFor(me)).some(({ key }) => key === 'jobs')).toBe(false);
    renderInTheme(await Page());
    expect(screen.getByText(/do not have access/)).toBeTruthy();
    expect(await askAgain(mail, runId)).toBe('refused');
    expect(send).not.toHaveBeenCalled();
  },
);

it.each([
  [{ kind: 'unavailable', reason: 'network' }, 'unavailable'],
  [{ kind: 'error', requestId: null }, 'unavailable'],
  [{ kind: 'signed_out' }, 'refused'],
  [{ kind: 'forbidden' }, 'refused'],
] as const)('tells a check that failed from an admin without access: %o', async (me, answer) => {
  vi.mocked(loadMe).mockResolvedValue(me);
  expect(await askAgain(mail, runId)).toBe(answer);
  expect(send).not.toHaveBeenCalled();
});

it('shows the refused page if the API finds a shared install', async () => {
  send.mockResolvedValueOnce(Response.json({ error: { code: 'forbidden' } }, { status: 403 }));
  renderInTheme(await Page());
  expect(screen.getByText(/do not have access/)).toBeTruthy();
});

it('reports a read failure without an empty success message', async () => {
  send.mockRejectedValueOnce(new Error('offline'));
  renderInTheme(await Page());
  expect(screen.getByRole('alert').textContent).toMatch(/Could not load/);
  expect(screen.queryByText(healthy)).toBeNull();
});
