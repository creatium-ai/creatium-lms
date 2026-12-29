import { Dialog } from '@open-lms/maker-ui';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { useRouter } from 'next/navigation';
import { useState, type ContextType, type JSX } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../test/render';
import { useLive } from '../../(learner)/_course/use-live';
import { RetryButton } from '../../admin/_ui/StateActions';
import { reloadPage } from '../../_lms/leave';
import { UPDATE_COPY as C } from '../copy';
import { forgetOldPage, markOld, refreshAfterChange } from '../old-page';
import { OldPage } from '../OldPage';

vi.mock('../../_lms/leave', () => ({ reloadPage: vi.fn() }));

const send = vi.hoisted(() => vi.fn<() => Promise<Response>>());
// Before the page is watched, which keeps the browser's own `fetch` for good.
window.fetch = send as typeof fetch;

const refresh = vi.fn();
const router = { refresh } as unknown as NonNullable<ContextType<typeof AppRouterContext>>;

/** As Next.js answers a server action that this server does not have. */
const notFound = () =>
  Promise.resolve(new Response('', { status: 404, headers: { 'x-nextjs-action-not-found': '1' } }));
const HOOKS_OWN_WORDS = 'This may not have been saved.';

/** A form like those of the app: it catches a failure itself, and reads the page again. */
function Form({ readsAgain = false }: { readsAgain?: boolean }): JSX.Element {
  const pageRouter = useRouter();
  const [said, setSaid] = useState('');
  const save = async (): Promise<void> => {
    const answer = await window.fetch('/admin/people', { method: 'POST' }).catch(() => null);
    setSaid(answer?.ok ? 'Saved.' : HOOKS_OWN_WORDS);
    if (readsAgain) {
      refreshAfterChange(pageRouter);
    }
  };
  return (
    <>
      <input aria-label="Name" />
      <button onClick={() => void save()}>Save</button>
      <p>{said}</p>
    </>
  );
}

const open = (form = <Form />) =>
  renderInTheme(
    <AppRouterContext value={router}>
      <OldPage>{form}</OldPage>
    </AppRouterContext>,
  );
const typed = () => screen.getByLabelText<HTMLInputElement>('Name');
const notice = () => screen.queryByRole('dialog', { name: C.title });
const press = async (): Promise<void> => {
  screen.getByRole('button', { name: 'Save' }).focus();
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save' })));
};
const closeNotice = async (): Promise<void> => {
  fireEvent.click(screen.getAllByRole('button', { name: C.close })[0] as HTMLElement);
  await waitFor(() => expect(notice()).toBeNull());
};

beforeEach(() => {
  forgetOldPage();
  send.mockReset().mockImplementation(notFound);
  refresh.mockReset();
});
afterEach(cleanup);

it('says that the LMS was updated when the server does not have the action', async () => {
  open();
  expect(screen.getByRole('status').textContent).toBe('');
  fireEvent.change(typed(), { target: { value: 'A new name' } });
  await press();
  expect(notice()?.textContent).toContain(C.body);
  expect(typed().value).toBe('A new name');
});

it('keeps focus while background actions repeat after dismissal', async () => {
  open();
  await press();
  await closeNotice();
  typed().focus();
  await act(async () => {
    await window.fetch('/admin/courses', { method: 'POST' });
  });
  expect(notice()).toBeNull();
  expect(document.activeElement).toBe(typed());
  await press();
  expect(notice()).toBeTruthy();
});

it('leaves a bar after it is closed, and the focus where it was', async () => {
  open();
  await press();
  await closeNotice();
  expect(screen.getByRole('status').textContent).toBe(C.bar);
  expect(screen.getByRole('button', { name: C.reload })).toBeTruthy();
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Save' }));
});

it('keeps Reload in the keyboard loop of the dialog under the notice', async () => {
  const user = userEvent.setup();
  open(
    <Dialog open title="Editing" onClose={vi.fn()}>
      <Form />
    </Dialog>,
  );
  await press();
  await user.keyboard('{Escape}');
  await waitFor(() => expect(notice()).toBeNull());
  const dialog = within(screen.getByRole('dialog', { name: 'Editing' }));
  const reload = await dialog.findByRole('button', { name: C.reload });
  dialog.getByLabelText('Name').focus();
  await user.tab({ shift: true });
  expect(document.activeElement).toBe(reload);
  await user.keyboard('{Enter}');
  expect(reloadPage).toHaveBeenCalledOnce();
});

function Course() {
  const live = useLive(
    'course',
    async () => ({ ok: true, data: 'course' }),
    (name) => name,
  );
  return (
    <button onClick={() => live.fail({ code: 'deactivated', requestId: null })}>
      Check access
    </button>
  );
}

it('lets the access guard replace the course on an old page', async () => {
  open(<Course />);
  act(markOld);
  await closeNotice();
  fireEvent.click(screen.getByText('Check access'));
  expect(refresh).toHaveBeenCalledOnce();
});

it('allows an explicit retry after the notice closes', async () => {
  open(<RetryButton />);
  act(markOld);
  await closeNotice();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(refresh).toHaveBeenCalledOnce();
});

it('comes back at the next press, once, beside the same bar', async () => {
  open();
  await press();
  await press();
  expect(screen.getAllByRole('dialog')).toHaveLength(1);
  await closeNotice();
  await press();
  expect(screen.getAllByRole('dialog')).toHaveLength(1);
  expect(screen.getByRole('status').textContent).toBe(C.bar);
});

it('says nothing more after a later save that worked, and still reads nothing again', async () => {
  open(<Form readsAgain />);
  await press();
  await closeNotice();
  // Uploads, lesson packages and the page editor have addresses that outlive an update.
  send.mockResolvedValue(new Response());
  await press();
  expect(screen.getByText('Saved.')).toBeTruthy();
  expect(notice()).toBeNull();
  expect(refresh).not.toHaveBeenCalled();
  expect(screen.getByRole('status').textContent).toBe(C.bar);
});

it('does not let the page load anew by itself, which would take the typed text away', async () => {
  open(<Form readsAgain />);
  await press();
  expect(refresh).not.toHaveBeenCalled();
  expect(notice()).toBeTruthy();
});

it.each([
  ['no answer', () => Promise.reject(new TypeError('Failed to fetch'))],
  ['an error of the server', () => Promise.resolve(new Response('', { status: 500 }))],
  ['a page that is not there', () => Promise.resolve(new Response('', { status: 404 }))],
])('leaves %s to the form', async (_name, answer) => {
  send.mockImplementation(answer);
  open(<Form readsAgain />);
  await press();
  expect(screen.getByText(HOOKS_OWN_WORDS)).toBeTruthy();
  expect(notice()).toBeNull();
  expect(refresh).toHaveBeenCalledTimes(1);
});

const loseScript = (src: string): void => {
  const script = document.createElement('script');
  script.src = src;
  document.head.append(script);
  script.dispatchEvent(new Event('error'));
  script.remove();
};
const CHUNK = '/_next/static/chunks/writer.js';

const file = (type: string, status = 200) =>
  Promise.resolve(new Response('', { status, headers: { 'content-type': type } }));

it.each([
  ['nothing', () => file('text/plain', 404)],
  // As the server does: the pages of learners answer every address that it does not know.
  ['a page', () => file('text/html; charset=utf-8')],
])('says the same when %s stands where a script was', async (_name, answer) => {
  send.mockImplementation(answer);
  open();
  loseScript(CHUNK);
  await waitFor(() => expect(notice()).toBeTruthy());
  expect(send).toHaveBeenCalledWith(expect.stringContaining(CHUNK), {
    method: 'HEAD',
    cache: 'no-store',
  });
});

it('opens once for all the scripts of one step, also when an answer comes late', async () => {
  let answerLate = (_answer: Response): void => undefined;
  const late = new Promise<Response>((resolve) => (answerLate = resolve));
  send.mockImplementationOnce(() => file('text/html')).mockReturnValueOnce(late);
  open();
  loseScript(CHUNK);
  loseScript('/_next/static/chunks/its-other-half.js');
  await waitFor(() => expect(notice()).toBeTruthy());
  await closeNotice();
  await act(async () => answerLate(await file('text/html')));
  expect(send).toHaveBeenCalledTimes(2);
  expect(notice()).toBeNull();
});

it('stays closed when a script of the same step fails only then', async () => {
  send.mockImplementation(() => file('text/html'));
  open();
  loseScript(CHUNK);
  await waitFor(() => expect(notice()).toBeTruthy());
  await closeNotice();
  loseScript('/_next/static/chunks/its-other-half.js');
  await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
  expect(notice()).toBeNull();
});

it('opens again for a script of a later step', async () => {
  send.mockImplementation(() => file('text/html'));
  open();
  loseScript(CHUNK);
  await waitFor(() => expect(notice()).toBeTruthy());
  await closeNotice();
  fireEvent.click(typed());
  loseScript(CHUNK);
  await waitFor(() => expect(notice()).toBeTruthy());
  expect(screen.getAllByRole('dialog')).toHaveLength(1);
});

it('opens for a script after a refused step was read', async () => {
  open();
  await press();
  await closeNotice();
  send.mockImplementation(() => file('text/html'));
  fireEvent.keyDown(typed(), { key: 'Enter' });
  loseScript(CHUNK);
  await waitFor(() => expect(notice()).toBeTruthy());
});

it.each([
  ['the connection is gone', CHUNK, () => Promise.reject(new TypeError('Failed to fetch'))],
  ['the script is there after all', CHUNK, () => file('application/javascript')],
  ['the server is not well', CHUNK, () => file('text/html', 502)],
  ['it is of another site', 'https://player.example.org/api.js', notFound],
])('says nothing of an update when a script fails and %s', async (_name, src, answer) => {
  send.mockImplementation(answer);
  open();
  loseScript(src);
  await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
  expect(notice()).toBeNull();
});
