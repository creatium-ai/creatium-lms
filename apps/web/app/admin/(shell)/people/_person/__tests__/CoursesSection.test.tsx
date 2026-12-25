import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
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
};
const card = () => within(screen.getByRole('region', { name: 'Courses' }));

afterEach(cleanup);

describe('the courses on a person\u2019s page', () => {
  it('say how far the person is in each', () => {
    renderInTheme(<CoursesSection view={{ kind: 'given', courses: [HALF], more: false }} />);
    const item = within(card().getByRole('list', { name: 'Courses' })).getByRole('listitem');
    expect(item.textContent).toBe('SafetyIn progress50%');
    expect(card().queryByText(/Only the newest/)).toBeNull();
  });

  it('say so when there are none, when there are more, and when they could not be read', () => {
    const { rerender } = renderInTheme(
      <CoursesSection view={{ kind: 'given', courses: [], more: false }} />,
    );
    expect(card().getByText('No courses yet.')).toBeTruthy();
    rerender(<CoursesSection view={{ kind: 'given', courses: [HALF], more: true }} />);
    expect(card().getByText('Only the newest courses are shown.')).toBeTruthy();
    rerender(<CoursesSection view={{ kind: 'problem' }} />);
    expect(card().getByRole('status').textContent).toMatch(/could not be loaded/);
  });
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
