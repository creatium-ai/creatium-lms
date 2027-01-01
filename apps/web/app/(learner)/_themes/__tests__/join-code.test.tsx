import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { myCourse } from '../../../../test/learning';
import { navigation, resetNavigation } from '../../../../test/next-navigation';
import { renderInTheme } from '../../../../test/render';
import type { JoinWithCode } from '../../_courses/join-code';
import { WithCodes } from '../../_courses/WithCodes';
import { THEMES } from '../index';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);

const button = 'button';
const ID = '00000000-0000-4000-8000-000000000003';
const OTHER = '00000000-0000-4000-8000-000000000004';
const HAVE = 'I have a code';
const offer = { id: ID, title: 'Listening', cover: '/a.jpg', needsCode: true as const };
const field = () => screen.getByLabelText('Code') as HTMLInputElement;
const type = (value: string) => fireEvent.change(field(), { target: { value } });
const submit = () =>
  fireEvent.click(within(screen.getByRole('dialog')).getByRole(button, { name: /^Join/ }));
const press = (name: string) => fireEvent.click(screen.getByRole(button, { name }));

beforeEach(() => resetNavigation('/courses'));
afterEach(cleanup);

describe.each(THEMES)('joining with a code, in $name', ({ id: theme, Courses }) => {
  const show = (join: JoinWithCode = vi.fn(async () => ({ courseId: ID })), over = {}) => {
    const given = { hasCodes: true, own: [myCourse()], offers: [offer], ...over };
    renderInTheme(
      <WithCodes join={join} hasCodes={given.hasCodes}>
        <Courses
          first={{ items: given.own, nextCursor: null }}
          offers={{ items: given.offers, nextCursor: null }}
          enroll={vi.fn()}
        />
      </WithCodes>,
    );
    return join;
  };
  const showOffers = () => (theme === 'studio' ? press('Not enrolled') : undefined);

  it('asks on the course itself, and opens it', async () => {
    const join = show();
    showOffers();
    expect(screen.queryByRole(button, { name: 'Enroll in Listening' })).toBeNull();
    press('Join with a code: Listening');
    expect(screen.getByRole('dialog').textContent).toContain('Listening');
    type('abcd 2345');
    submit();
    submit();
    await waitFor(() => expect(navigation.push).toHaveBeenCalledWith(`/courses/${ID}`));
    expect(join).toHaveBeenCalledOnce();
    expect(join).toHaveBeenCalledWith('abcd 2345', ID);
  });

  it('finds a course that is not listed', async () => {
    const join = show(
      vi.fn(async () => ({ courseId: OTHER })),
      { offers: [] },
    );
    press(HAVE);
    type('ABCD2345');
    submit();
    await waitFor(() => expect(navigation.push).toHaveBeenCalledWith(`/courses/${OTHER}`));
    expect(join).toHaveBeenCalledWith('ABCD2345', undefined);
  });

  it.each([
    ['requested', 'Request sent', 'Requested'],
    ['waitlisted', 'You are on the waitlist', 'On the waitlist'],
  ] as const)('says that they are %s, and opens nothing', async (answer, title, word) => {
    show(vi.fn(async () => answer));
    showOffers();
    press('Join with a code: Listening');
    type('ABCD2345');
    submit();
    expect(await screen.findByRole('dialog', { name: title })).toBeTruthy();
    fireEvent.click(screen.getByText('Close'));
    expect(navigation.refresh).toHaveBeenCalledOnce();
    expect(navigation.push).not.toHaveBeenCalled();
    cleanup();
    show(undefined, { offers: [{ ...offer, needsCode: undefined, way: answer }] });
    showOffers();
    expect(screen.getByText(word)).toBeTruthy();
    expect(screen.queryByRole(button, { name: 'Join with a code: Listening' })).toBeNull();
  });

  it('is there for someone with no course, and nowhere without codes', () => {
    show(undefined, { own: [], offers: [] });
    expect(screen.getByText('No courses yet')).toBeTruthy();
    press(HAVE);
    expect(field().placeholder).not.toBe('');
    cleanup();
    show(undefined, { hasCodes: false, offers: [] });
    expect(screen.queryByRole(button, { name: HAVE })).toBeNull();
    expect(screen.getByRole('heading', { level: 1 })).toBeTruthy();
  });

  it('keeps what was typed and says what to do', async () => {
    const join = vi
      .fn<JoinWithCode>()
      .mockResolvedValueOnce('wrong')
      .mockResolvedValueOnce('too_many')
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce('refused');
    show(join);
    press(HAVE);
    submit();
    expect(screen.getByText('Enter the code.')).toBeTruthy();
    expect(join).not.toHaveBeenCalled();
    type('ABCD2346');
    for (const said of [/does not open a course/, /Too many tries/, /Try again/]) {
      submit();
      expect(await screen.findByText(said)).toBeTruthy();
      expect(field().value).toBe('ABCD2346');
    }
    submit();
    await waitFor(() => expect(navigation.refresh).toHaveBeenCalledOnce());
    expect(navigation.push).not.toHaveBeenCalled();
  });
});
