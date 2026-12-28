import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { aWaitingChange, CHANGE_ID, newDetails } from '../../../../../../test/waiting-changes';
import { decideOnWaitingAction } from '../../_actions/actions';
import type { WaitingView } from '../load';
import { WaitingChanges } from '../WaitingChanges';

const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
vi.mock('../../_actions/actions', () => ({ decideOnWaitingAction: vi.fn() }));

const show = (...waiting: Exclude<WaitingView, 'unread'>) =>
  renderInTheme(<WaitingChanges courseId={COURSE_ID} waiting={waiting} />);
const see = (at = 0) => {
  fireEvent.click(screen.getAllByRole('button', { name: 'See what changed' })[at] as HTMLElement);
  return within(screen.getByRole('dialog'));
};
const press = (name: string) =>
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name }));

beforeEach(() => {
  refresh.mockReset();
  vi.mocked(decideOnWaitingAction).mockReset();
});
afterEach(cleanup);

describe('the changes that wait in a course', () => {
  it('are counted and named, with who asked, and nothing decides on them there', () => {
    show(aWaitingChange(), newDetails({ askedBy: null }));
    expect(screen.getByRole('heading', { name: '2 changes are waiting' })).toBeTruthy();
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      expect.stringMatching(/^Claude wants to add the module “Exits”Asked by Ada Example/),
      expect.stringMatching(/^ChatGPT wants to change the detailsAsked by someone who is no/),
    ]);
    expect(screen.queryByRole('button', { name: /Apply|Discard/ })).toBeNull();
  });

  it('are not mentioned when there are none', () => {
    show();
    expect(screen.queryByRole('heading')).toBeNull();
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('are said to be unread when the LMS did not answer', () => {
    renderInTheme(<WaitingChanges courseId={COURSE_ID} waiting="unread" />);
    expect(screen.getByRole('status').textContent).toMatch(/could not be loaded/);
  });
});

describe('one change', () => {
  it('shows old and new of each thing', () => {
    show(newDetails());
    const dialog = see();
    expect(dialog.getAllByRole('heading', { level: 3 }).map((one) => one.textContent)).toEqual([
      'Title',
      'What people can do after it',
    ]);
    expect(dialog.getAllByRole('definition').map((one) => one.textContent)).toEqual([
      'Fire safety',
      'Fire drill',
      'Find the exit',
      'Nothing',
    ]);
  });

  it('that adds something says so, without an empty old side', () => {
    show(aWaitingChange());
    const dialog = see();
    expect(dialog.getByText('This is new.')).toBeTruthy();
    expect(dialog.getAllByRole('definition')).toHaveLength(2);
    expect(dialog.queryByText('Now')).toBeNull();
  });

  it('that no longer fits can only be discarded', () => {
    show(aWaitingChange({ shown: null }));
    const dialog = see();
    expect(dialog.getByText(/no longer fits/)).toBeTruthy();
    expect(dialog.queryByRole('button', { name: 'Apply' })).toBeNull();
    expect(dialog.getByRole('button', { name: 'Discard' })).toBeTruthy();
  });

  it.each([
    ['Apply', 'apply', 'applied', /The course has it now/],
    ['Discard', 'discard', 'discarded', /stays as it was/],
    ['Apply', 'apply', 'discarded', /Somebody else discarded/],
  ] as const)('is sent with %s, and the page says what became of it', async (...given) => {
    const [name, decision, kind, said] = given;
    vi.mocked(decideOnWaitingAction).mockResolvedValue({ kind });
    show(aWaitingChange());
    see();
    press(name);
    await waitFor(() => expect(screen.getByRole('status').textContent).toMatch(said));
    expect(screen.queryByRole('dialog')).toBeNull();
    // Its button goes with the change.
    expect(document.activeElement).toBe(screen.getByRole('status'));
    expect(decideOnWaitingAction).toHaveBeenCalledExactlyOnceWith(COURSE_ID, CHANGE_ID, decision);
    expect(refresh).toHaveBeenCalled();
  });

  it('that is only looked at gives the focus back to its button', () => {
    show(aWaitingChange());
    const button = screen.getByRole('button', { name: 'See what changed' });
    button.focus();
    see();
    press('Close');
    expect(document.activeElement).toBe(button);
  });

  it('is sent once however often it is pressed', () => {
    vi.mocked(decideOnWaitingAction).mockReturnValue(new Promise(() => undefined));
    show(aWaitingChange());
    see();
    press('Apply');
    press('Discard');
    expect(decideOnWaitingAction).toHaveBeenCalledOnce();
  });

  it.each([
    [{ kind: 'conflict' }, /no longer fits/],
    [{ kind: 'forbidden' }, /can no longer do this/],
    [{ kind: 'unreachable' }, /could not be reached/],
  ] as const)('that was refused stays open and says why: %o', async (refusal, said) => {
    vi.mocked(decideOnWaitingAction).mockResolvedValue(refusal);
    show(aWaitingChange());
    see();
    press('Apply');
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(said));
    expect(screen.getByRole('dialog')).toBeTruthy();
  });
});
