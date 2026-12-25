import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { aScore, SCORED_LESSONS } from '../../../../../../test/scores';
import { Scores } from '../Scores';
import { toScores } from '../score-words';

const one = toScores([aScore({ scaled: 0.85, verdict: 'passed' })]);
const [quiz] = SCORED_LESSONS;
const oneLesson = toScores(quiz ? [quiz] : []);
const several = toScores(SCORED_LESSONS);
const TITLE = 'Scores of Grace Mbeki';

afterEach(cleanup);

describe('the scores of one enrolment', () => {
  it('are nothing where there is none', () => {
    const { container } = renderInTheme(<Scores scores={[]} title={TITLE} />);
    expect(container.textContent).toBe('');
  });

  it('are read at once when there is one, the verdict in words', () => {
    const { container } = renderInTheme(<Scores scores={one} title={TITLE} />);
    expect(container.textContent).toBe('85% Passed');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('say what they are in the middle of a line', () => {
    const { container } = renderInTheme(<Scores scores={one} title={TITLE} inLine />);
    expect(container.textContent).toBe('Score: 85%, passed');
  });

  it('name the lesson of one score, as the others of the course have none', () => {
    const { container } = renderInTheme(<Scores scores={oneLesson} title={TITLE} />);
    expect(container.textContent).toBe('85% Passed Safety quiz');
  });

  it('name it in the middle of a line too', () => {
    const { container } = renderInTheme(<Scores scores={oneLesson} title={TITLE} inLine />);
    expect(container.textContent).toBe('Score in Safety quiz: 85%, passed');
  });

  it.each([true, false])('open as a list of lessons when there are several', async (inLine) => {
    renderInTheme(<Scores scores={several} title={TITLE} inLine={inLine} />);
    const open = screen.getByRole('button', { name: `3 scores. ${TITLE}` });
    expect(open.textContent).toBe('3 scores');
    fireEvent.click(open);
    const dialog = screen.getByRole('dialog', { name: TITLE });
    const rows = within(dialog).getAllByRole('row').slice(1);
    expect(rows.map((row) => within(row).getAllByRole('cell').length)).toEqual([2, 2, 2]);
    expect(rows.map((row) => row.textContent)).toEqual([
      'Safety quiz85% Passed',
      'Ladder check-25% Failed',
      'Final essay105% so far',
    ]);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});
