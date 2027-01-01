import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { answered, aSurvey, STARS } from '../../../../../../test/survey';
import { FeedbackSection } from '../FeedbackSection';
import type { FeedbackView } from '../load';

const show = (view: FeedbackView | undefined) =>
  renderInTheme(<FeedbackSection courseId="c1" view={view} />);
const link = (name: string) => screen.queryByRole('link', { name })?.getAttribute('href');

afterEach(cleanup);

describe('feedback on a course page', () => {
  it('says what is asked and leads to the questions', () => {
    show({ kind: 'survey', survey: aSurvey() });
    expect(screen.getByRole('region', { name: 'Feedback' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Feedback' })).toBeTruthy();
    expect(screen.getByText('3 questions, no names')).toBeTruthy();
    expect(link('Change feedback')).toBe('/admin/courses/c1/feedback');
    cleanup();
    show({ kind: 'survey', survey: aSurvey({ withNames: true, questions: [STARS] }) });
    expect(screen.getByText('1 question, with names')).toBeTruthy();
    cleanup();
    show({ kind: 'survey', survey: aSurvey({ enabled: false }) });
    expect(screen.getByText('Off')).toBeTruthy();
  });

  it('leads to the answers once there are some', () => {
    show({ kind: 'survey', survey: answered() });
    expect(screen.getByText('4.3 of 5')).toBeTruthy();
    expect(link('12 answers')).toBe('/admin/courses/c1/feedback#answers');
  });

  it('says that it could not be read, never "Off"', () => {
    show({ kind: 'problem', problem: { kind: 'error', requestId: null } });
    expect(screen.getByText(/could not be read/)).toBeTruthy();
    expect(screen.queryByText('Off')).toBeNull();
  });

  it.each([undefined, { kind: 'missing' } as const])('is not there without a course', (view) => {
    show(view);
    expect(screen.queryByRole('region')).toBeNull();
  });
});
