import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { aScore, SCORED_LESSONS } from '../../../../../../test/scores';
import { toScores } from '../../../courses/_scores/score-words';
import { CoursesSection } from '../CoursesSection';
import type { PersonCourseRow } from '../person-courses';

const HALF: PersonCourseRow = {
  coverPhoto: null,
  coverVersion: null,
  id: 'c1',
  title: 'Safety',
  state: 'in_progress',
  share: 0.5,
  scores: [],
  draft: false,
};
const card = () => within(screen.getByRole('region', { name: 'Courses' }));
const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

afterEach(cleanup);

describe('the courses on a person\u2019s page', () => {
  it('say how far the person is in each', () => {
    renderInTheme(<CoursesSection view={{ kind: 'given', courses: [HALF], more: false }} />);
    const item = within(card().getByRole('list', { name: 'Courses' })).getByRole('listitem');
    expect(item.textContent).toBe('SafetyIn progress50%');
    expect(card().queryByText(/Only the newest/)).toBeNull();
  });

  it('say so when there are none or when there are more', () => {
    const { rerender } = renderInTheme(
      <CoursesSection view={{ kind: 'given', courses: [], more: false }} />,
    );
    expect(card().getByText('No courses yet.')).toBeTruthy();
    expect(card().queryByRole('button', { name: 'Try again' })).toBeNull();
    rerender(<CoursesSection view={{ kind: 'given', courses: [HALF], more: true }} />);
    expect(card().getByText(/^Only the newest courses are shown/)).toBeTruthy();
    expect(card().queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('keeps loaded courses visible while offering a retry for the rest', () => {
    renderInTheme(
      <CoursesSection view={{ kind: 'given', courses: [HALF], more: true, interrupted: true }} />,
    );
    expect(card().getByText('Safety')).toBeTruthy();
    expect(card().getByText('Some courses could not be loaded.')).toBeTruthy();
    expect(card().queryByText(/Only the newest/)).toBeNull();
    fireEvent.click(card().getByRole('button', { name: 'Try again' }));
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});

it('says that a finished course is taken again for a new certificate', () => {
  const again: PersonCourseRow = { ...HALF, state: 'completed', share: 1, renewing: true };
  renderInTheme(<CoursesSection view={{ kind: 'given', courses: [again], more: false }} />);
  expect(card().getByRole('listitem').textContent).toBe('SafetyCompleted · Renewing100%');
});

it('says 100% only of a finished course', () => {
  const almost: PersonCourseRow = { ...HALF, share: 1 };
  renderInTheme(<CoursesSection view={{ kind: 'given', courses: [almost], more: false }} />);
  expect(card().getByRole('listitem').textContent).toBe('SafetyIn progress99%');
  expect(card().getByRole('listitem').querySelector('i')?.style.width).toBe('99%');
});

it('does not say there are none when older ones were not looked at', () => {
  renderInTheme(<CoursesSection view={{ kind: 'given', courses: [], more: true }} />);
  expect(card().queryByText('No courses yet.')).toBeNull();
  expect(card().getByText(/Older ones are not shown here/)).toBeTruthy();
});

describe('what is left to do, and what is done', () => {
  const course = (title: string, state: PersonCourseRow['state']): PersonCourseRow => ({
    ...HALF,
    id: title,
    title,
    state,
    share: state === 'completed' ? 1 : 0,
  });
  const MIXED = [
    course('New', 'not_started'),
    course('Finished', 'completed'),
    course('Opened', 'in_progress'),
    course('Older', 'not_started'),
  ];
  const show = (courses: PersonCourseRow[], more = false) =>
    renderInTheme(<CoursesSection view={{ kind: 'given', courses, more }} />);
  const tab = (name: string) => card().getByRole('tab', { name });
  const rows = () =>
    card()
      .queryAllByRole('listitem')
      .map((row) => row.textContent);

  it('starts with what is left, the courses in progress first', () => {
    show(MIXED);
    expect(tab('To do 3').getAttribute('aria-selected')).toBe('true');
    expect(rows()).toEqual(['OpenedIn progress0%', 'NewNot started', 'OlderNot started']);
  });

  it('shows what is done when asked', () => {
    show(MIXED);
    fireEvent.click(tab('Done 1'));
    expect(rows()).toEqual(['FinishedCompleted100%']);
  });

  it('draws no bar for a course that was not started', () => {
    show([course('New', 'not_started')]);
    expect(card().getByRole('listitem').querySelector('i')).toBeNull();
  });

  it('starts with what is done for a person who has done it all', () => {
    show([course('Finished', 'completed')]);
    expect(tab('Done 1').getAttribute('aria-selected')).toBe('true');
    fireEvent.click(tab('To do 0'));
    expect(card().getByText('Nothing left to do.')).toBeTruthy();
  });

  it('counts nothing where only the newest were read, and says that they are not all', () => {
    show(MIXED, true);
    expect(tab('To do')).toBeTruthy();
    expect(tab('Done')).toBeTruthy();
    expect(
      card().getByText('Only the newest courses are shown, so neither list is complete.'),
    ).toBeTruthy();
  });

  it('does not say that nothing is left where older courses were not read', () => {
    show([course('Finished', 'completed')], true);
    fireEvent.click(tab('To do'));
    expect(card().queryByText('Nothing left to do.')).toBeNull();
    expect(card().getByText('None of their newest courses.')).toBeTruthy();
  });

  it('says of a course that is not published that it is a draft: the counts above leave it out', () => {
    show([{ ...course('Hidden', 'completed'), draft: true }]);
    expect(rows()).toEqual(['HiddenCompleted, draft100%']);
  });

  it('has no switch for a person without courses', () => {
    show([]);
    expect(card().queryByRole('tab')).toBeNull();
  });
});

describe('the scores of a person\u2019s courses', () => {
  const show = (scores: PersonCourseRow['scores']) =>
    renderInTheme(
      <CoursesSection view={{ kind: 'given', courses: [{ ...HALF, scores }], more: false }} />,
    );

  it('are said beside how far they are', () => {
    show(toScores([aScore({ scaled: 0.4, verdict: 'failed', final: false })]));
    const said = 'SafetyIn progress \u2022 Score: 40%, failed so far50%';
    expect(card().getByRole('listitem').textContent).toBe(said);
  });

  it('open as a list when there are several', () => {
    show(toScores(SCORED_LESSONS));
    fireEvent.click(card().getByRole('button', { name: '3 scores. Scores in Safety' }));
    const dialog = screen.getByRole('dialog', { name: 'Scores in Safety' });
    expect(within(dialog).getByText('Failed')).toBeTruthy();
  });
});
