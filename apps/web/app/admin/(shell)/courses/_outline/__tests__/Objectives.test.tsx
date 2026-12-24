import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { CourseOutline } from '../CourseOutline';

const show = (objectives: string[], alone: boolean) =>
  renderInTheme(
    <CourseOutline
      title="Price talk"
      heading="h2"
      description={null}
      objectives={objectives}
      category={null}
      cover={{ thumbnailUrl: null }}
      status="Draft"
      modules={[]}
      alone={alone}
    />,
  );
const NAME = { name: 'What they learn' };
const linesIn = (part: HTMLElement) =>
  within(part)
    .getAllByRole('listitem')
    .map((line) => line.textContent);

afterEach(cleanup);

describe('what people learn in a course', () => {
  it('is a card of its own on the page of the course, with a check mark a line', () => {
    show(['Ask first', 'Listen'], true);
    const card = screen.getByRole('region', NAME);
    expect(linesIn(card)).toEqual(['Ask first', 'Listen']);
    expect(card.querySelectorAll('li svg')).toHaveLength(2);
  });

  it('is part of the details in the last step of a new course', () => {
    show(['Ask first'], false);
    const details = within(screen.getByRole('group', { name: 'Course details' }));
    expect(linesIn(details.getByRole('group', NAME))).toEqual(['Ask first']);
  });

  it.each([true, false])('is not there when the course says none (alone: %s)', (alone) => {
    show([], alone);
    expect(screen.queryByText(NAME.name)).toBeNull();
  });
});
