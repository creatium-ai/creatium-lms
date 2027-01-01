import type { CourseRequests } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { callAdminApi } from '../../../../../_api/admin-call';
import { FullCourse, FullNotice } from '../FullCourse';
import { loadJoining } from '../load';
import { Requests } from '../Requests';

const refresh = vi.fn();
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh }),
  unstable_isUnrecognizedActionError: () => false,
}));
vi.mock('../../../../../_api/admin-call', () => ({ callAdminApi: vi.fn() }));
const api = vi.mocked(callAdminApi);

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const person = (n: number, name: string | null) => ({
  id: id(n),
  userId: id(n + 4),
  name,
  email: `person${n}@example.test`,
  since: '2026-12-01T09:00:00.000Z',
});
const list = (...people: ReturnType<typeof person>[]) => ({ total: people.length, people });
const NOW: CourseRequests = {
  offered: true,
  askFirst: false,
  places: null,
  taken: 0,
  requests: list(),
  waitlist: list(),
};

async function show(change: Partial<CourseRequests> = {}) {
  api.mockResolvedValueOnce({ ok: true, data: { ...NOW, ...change } });
  const { card, requests, full } = await loadJoining(COURSE_ID);
  renderInTheme(
    <FullCourse full={full}>
      {card}
      {requests}
      <FullNotice />
    </FullCourse>,
  );
}
const button = (name: string) => screen.getByRole('button', { name });
const click = (name: string) => fireEvent.click(button(name));
const places = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Places' });
const type = (value: string) => fireEvent.change(places(), { target: { value } });
const sent = () => api.mock.lastCall?.[0];

beforeEach(() => {
  api.mockReset();
  refresh.mockReset();
});
afterEach(cleanup);

describe('how people join', () => {
  it('starts with no limit and nothing to save, and is not there for a course nobody finds', async () => {
    await show();
    expect(screen.getByRole('radio', { name: 'By themselves', checked: true })).toBeTruthy();
    expect(places().value).toBe('');
    expect(places().placeholder).toBe('No limit');
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByText(/course is full/)).toBeNull();
    cleanup();
    await show({ offered: false });
    expect(screen.queryByRole('group')).toBeNull();
  });

  it('saves both settings with what they were', async () => {
    await show({ taken: 3 });
    fireEvent.click(screen.getByRole('radio', { name: 'Ask first' }));
    type('20');
    const saved = { offered: true, askFirst: true, places: 20, taken: 3 };
    api.mockResolvedValueOnce({ ok: true, data: saved });
    click('Save changes');
    expect((await screen.findByRole('status')).textContent).toBe('Saved.');
    expect(sent()).toMatchObject({
      method: 'PUT',
      body: { askFirst: true, places: 20, was: { askFirst: false, places: null } },
    });
    expect(screen.getByText('3 of 20 taken')).toBeTruthy();
  });

  it.each(['0', 'many', '1.5', '100001'])('does not send %s places', async (value) => {
    await show();
    type(value);
    click('Save changes');
    expect(screen.getByText(/whole number from 1/)).toBeTruthy();
    expect(api).toHaveBeenCalledTimes(1);
    click('Cancel');
    expect(places().value).toBe('');
  });

  it('keeps what was typed when somebody else was faster', async () => {
    await show();
    type('5');
    api.mockResolvedValueOnce({ ok: false, kind: 'conflict' });
    click('Save changes');
    expect((await screen.findByRole('alert')).textContent).toContain('Someone else changed');
    expect(places().value).toBe('5');
  });
});

describe('requests', () => {
  const region = (name: string) => within(screen.getByRole('region', { name }));
  const done = { enrolled: 0, waitlisted: 0, declined: 0, gone: 0 };

  it('say which direct manager was asked', async () => {
    const asked = { ...person(1, 'Ada'), manager: 'Nia Cole' };
    await show({ askFirst: true, requests: list(asked, person(2, null)) });
    expect(screen.getByText('person1@example.test · Waits for Nia Cole')).toBeTruthy();
  });

  it('has buttons for the only one right away, and says what came of it', async () => {
    await show({ requests: list(person(1, 'Ada')) });
    expect(region('Requests (1)').getByText('Ada')).toBeTruthy();
    expect(screen.queryByRole('checkbox')).toBeNull();
    api.mockResolvedValueOnce({ ok: true, data: { ...done, enrolled: 1 } });
    click('Approve');
    expect(await screen.findByText('1 person enrolled.')).toBeTruthy();
    expect(sent()).toMatchObject({ body: { ids: [id(1)], from: 'requests', approve: true } });
    expect(refresh).toHaveBeenCalledOnce();
  });

  it('answers those that are ticked, with a reason for who is declined', async () => {
    await show({ requests: list(person(1, 'Ada'), person(2, null), person(3, 'Cleo')) });
    expect(button('Decline').hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select all' }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Cleo/ }));
    click('Decline');
    const dialog = within(screen.getByRole('dialog', { name: 'Decline 2 people?' }));
    fireEvent.change(dialog.getByRole('textbox', { name: 'Reason' }), {
      target: { value: ' Next month. ' },
    });
    api.mockResolvedValueOnce({ ok: true, data: { ...done, declined: 1, gone: 1 } });
    fireEvent.click(dialog.getByRole('button', { name: 'Decline' }));
    expect(
      await screen.findByText('1 person declined. 1 person not waiting any more.'),
    ).toBeTruthy();
    expect(sent()).toMatchObject({
      body: { ids: [id(1), id(2)], from: 'requests', approve: false, reason: 'Next month.' },
    });
  });

  it('declines who it asked about, also when the list was read again meanwhile', async () => {
    const answer = vi.fn().mockResolvedValue({ ...done, gone: 1 });
    const of = (view: Partial<CourseRequests>) => (
      <Requests courseId={COURSE_ID} view={{ ...NOW, ...view }} answer={answer} />
    );
    const { rerender } = renderInTheme(of({ requests: list(person(1, 'Ada')) }));
    click('Decline');
    rerender(of({ requests: list(person(2, 'Ben')) }));
    const dialog = within(screen.getByRole('dialog', { name: 'Decline 1 person?' }));
    fireEvent.click(dialog.getByRole('button', { name: 'Decline' }));
    expect(await screen.findByText('1 person not waiting any more.')).toBeTruthy();
    expect(answer).toHaveBeenCalledWith(
      COURSE_ID,
      expect.objectContaining({ ids: [id(1)], approve: false }),
    );
  });

  it('says that a course is full, and has the waitlist in the same place', async () => {
    await show({
      askFirst: true,
      places: 1,
      taken: 1,
      requests: list(person(1, 'Ada')),
      waitlist: list(person(2, 'Ben')),
    });
    expect(region('Requests (1)').getByText(/goes on the waitlist/)).toBeTruthy();
    expect(
      screen.getByText('This course is full. Who you enroll gets it all the same.'),
    ).toBeTruthy();
    const waitlist = region('Waitlist (1)');
    api.mockResolvedValueOnce({ ok: true, data: { ...done, enrolled: 1 } });
    fireEvent.click(waitlist.getByRole('button', { name: 'Enroll now' }));
    await screen.findByText('1 person enrolled.');
    expect(sent()).toMatchObject({ body: { ids: [id(2)], from: 'waitlist' } });
  });

  it('says so when an answer or the list did not come through', async () => {
    await show({ requests: list(person(1, 'Ada')) });
    api.mockResolvedValueOnce({ ok: false, kind: 'error', requestId: null });
    click('Approve');
    expect(await screen.findByText(/couldn’t confirm this/)).toBeTruthy();
    cleanup();
    api.mockResolvedValueOnce({ ok: false, kind: 'unavailable', reason: 'network' });
    renderInTheme(<>{(await loadJoining(COURSE_ID)).requests}</>);
    expect(screen.getByText('We could not load the requests for this course.')).toBeTruthy();
    api.mockResolvedValueOnce({ ok: false, kind: 'forbidden' });
    expect(await loadJoining(COURSE_ID)).toEqual({ card: null, requests: null, full: false });
  });
});
