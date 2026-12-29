import { UnrecognizedActionError } from 'next/dist/client/components/unrecognized-action-error';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aLearner } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { changeEnrolment } from '../../../../../_api/courses';
import { closeNotice, forgetOldPage, markOld } from '../../../../../_update/old-page';
import { changeBulkDueAction } from '../../_actions/actions';
import { abilitiesOf } from '../../_course/abilities';
import { LearnersSection } from '../LearnersSection';
import { toRow } from '../model';

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),

  useRouter: () => router,
  usePathname: () => '/admin/courses/c1',
}));
vi.mock('../../../../../_api/courses', () => ({ changeEnrolment: vi.fn() }));
vi.mock('../../_actions/actions', () => ({ changeBulkDueAction: vi.fn() }));

const course = { id: '11111111-1111-4111-8111-111111111101', title: 'First aid' };
const seen = '2990-02-01T23:59:59.000Z';
const other = '2990-04-02T23:59:59.000Z';
const fixed = (at: string) => ({ kind: 'fixed', at });
const none = { kind: 'none' };
const id = (n: number) => `22222222-2222-4222-8222-22222222220${n}`;

function page(manage = true, current = seen, after: string | null = null) {
  const rows = ['Alex', 'Blair', 'Casey', 'Drew', 'Ellis'].map((displayName, i) =>
    toRow(
      aLearner({
        displayName,
        userId: id(i),
        enrolmentId: id(i),
        byHand: i !== 3,
        removedAt: i === 4 ? seen : null,
        ownDueAt: i === 1 ? current : null,
        dueAt: i === 1 ? seen : null,
        endsAt: null,
      }),
    ),
  );
  return (
    <LearnersSection
      course={course}
      base="/admin/courses/c1"
      abilities={abilitiesOf(manage ? ['enrolments.manage'] : [])}
      view={{ kind: 'learners', status: 'all', rows, after, next: null }}
    />
  );
}

const check = (name: string) => screen.getByRole('checkbox', { name }) as HTMLInputElement;
const button = (name: string) => screen.getByRole('button', { name });
const change = 'Change due dates';
const api = vi.mocked(changeEnrolment);
const ok = { ok: true, data: {} as never } as const;

beforeEach(async () => {
  vi.resetAllMocks();
  forgetOldPage();
  const { setBulkDue } = await import('../../_actions/dates');
  vi.mocked(changeBulkDueAction).mockImplementation(setBulkDue);
  api.mockResolvedValue(ok);
});
afterEach(cleanup);

describe('changing individual due dates on the course list', () => {
  it('keeps two saves and names the conflict when a selected date changes', async () => {
    const user = userEvent.setup();
    const view = renderInTheme(page());
    expect(check('Select Drew').disabled).toBe(true);
    expect(check('Select Ellis').disabled).toBe(true);
    check('Select all rows').focus();
    await user.keyboard(' ');
    expect(screen.getByText('3 selected')).toBeTruthy();
    view.rerender(page(true, other));
    await user.click(button(change));
    const due = fixed('2990-06-01T23:59:59.000Z');
    fireEvent.change(screen.getByLabelText('Due date'), { target: { value: '2990-06-01' } });
    api.mockImplementation(async (_, person, body) =>
      person === id(1) && body.dueWas?.kind === 'fixed' && body.dueWas.at !== other
        ? { ok: false, kind: 'conflict', paths: ['body.dueWas'] }
        : ok,
    );
    await user.click(button('Save'));
    expect(api.mock.calls).toEqual([
      [course.id, id(0), { due, dueWas: none }],
      [course.id, id(1), { due, dueWas: fixed(seen) }],
      [course.id, id(2), { due, dueWas: none }],
    ]);
    expect(await screen.findByText('2 of 3 saved')).toBe(document.activeElement);
    const saved = screen.getByRole('list', { name: 'Saved' });
    expect(
      within(saved)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Alex', 'Casey']);
    const refused = screen.getByRole('list', { name: 'Needs attention' });
    expect(refused.textContent).toMatch(/Blair.*Someone else changed/);
    await user.click(button('Done'));
    expect(router.refresh).toHaveBeenCalledOnce();
    expect(document.activeElement?.contains(screen.getByRole('table'))).toBe(true);
    expect(document.activeElement).not.toBe(document.body);
    expect(check('Select Alex').checked).toBe(false);
  });

  it('shares phone and table selection, validates the date and can clear it explicitly', async () => {
    renderInTheme(page());
    const phone = screen.getByRole('list', { hidden: true });
    fireEvent.click(within(phone).getByLabelText('Select Blair'));
    expect(check('Select Blair').checked).toBe(true);
    fireEvent.click(button(change));
    fireEvent.click(button('Save'));
    expect(screen.getByText(/Choose a date from today/)).toBeTruthy();
    expect(api).not.toHaveBeenCalled();
    fireEvent.click(check('Set a due date'));
    fireEvent.click(button('Remove due dates'));
    expect(await screen.findByText('1 of 1 saved')).toBeTruthy();
    expect(api).toHaveBeenCalledWith(course.id, id(1), { due: none, dueWas: fixed(seen) });
  });

  it('hides the controls without permission and resets selection on another page', () => {
    const view = renderInTheme(page(false));
    expect(screen.queryByRole('checkbox', { hidden: true })).toBeNull();
    view.rerender(page());
    fireEvent.click(check('Select Alex'));
    expect(button(change)).toBeTruthy();
    view.rerender(page(true, seen, 'next'));
    expect(check('Select Alex').checked).toBe(false);
    expect(screen.queryByRole('button', { name: change })).toBeNull();
  });
});

describe('a save without an answer', () => {
  const typed = () => screen.getByLabelText<HTMLInputElement>('Due date');
  const save = async (failure: () => void) => {
    vi.mocked(changeBulkDueAction).mockImplementation(async () => {
      failure();
      throw new Error('no answer');
    });
    fireEvent.click(button('Save'));
    await waitFor(() => expect(changeBulkDueAction).toHaveBeenCalled());
  };
  const type = () => {
    renderInTheme(page());
    fireEvent.click(check('Select Alex'));
    fireEvent.click(button(change));
    fireEvent.change(typed(), { target: { value: '2990-06-01' } });
  };

  it('keeps the date that was typed when the page is from before an update', async () => {
    type();
    await save(() => {
      markOld();
      throw new UnrecognizedActionError('no such action');
    });
    await waitFor(() => expect(button('Save').getAttribute('aria-busy')).not.toBe('true'));
    expect(typed().value).toBe('2990-06-01');
    expect(screen.queryByText(/ saved$/)).toBeNull();
    fireEvent.click(button('Cancel'));
    expect(check('Select Alex').checked).toBe(true);
  });

  it.each([
    ['on a page of today', () => undefined],
    ['while an unrelated update notice is open', markOld],
    ['on an old page, when it is the connection this time', () => (markOld(), closeNotice())],
  ])('lists who is not known to be saved %s', async (_when, before) => {
    before();
    type();
    await save(() => undefined);
    expect(await screen.findByText('0 of 1 saved')).toBeTruthy();
    expect(screen.queryByLabelText('Due date')).toBeNull();
  });
});
