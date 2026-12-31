import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { aCourse } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { checkForm, rulesOf, valuesOf } from '../course-form';
import { CourseFields } from '../CourseFields';

const sectioned = (inOrder?: boolean) =>
  aCourse({ content: null, moduleCounts: { modules: 2, items: 3 }, inOrder });
const sentFor = (course: ReturnType<typeof aCourse>) => {
  const checked = checkForm(valuesOf(course), rulesOf(course));
  return checked.ok ? checked.body : undefined;
};
const name = { name: 'Lessons open in order' };

function show(course: ReturnType<typeof aCourse>) {
  const set = vi.fn();
  renderInTheme(
    <CourseFields
      values={valuesOf(course)}
      errors={{}}
      set={set}
      disabled={false}
      rules={rulesOf(course)}
    />,
  );
  return set;
}

afterEach(cleanup);

describe('the switch for lessons that open in order', () => {
  it('explains which lessons learners can skip', async () => {
    const set = show(sectioned(false));
    const order = screen.getByRole('switch', name);
    expect(order.getAttribute('aria-checked')).toBe('false');
    expect(
      screen.getByText(
        'Learners finish required lessons in order. A package can require an optional lesson first.',
      ),
    ).toBeTruthy();
    await userEvent.click(order);
    expect(set).toHaveBeenCalledWith({ inOrder: true });
  });

  it.each([
    ['a course that is a single thing', aCourse({ inOrder: false })],
    ['a server that does not know of it', sectioned(undefined)],
  ])('is not there for %s, and nothing about it is sent', (_case, course) => {
    show(course);
    expect(screen.queryByRole('switch', name)).toBeNull();
    expect(sentFor(course)).not.toHaveProperty('inOrder', expect.anything());
  });

  it.each([true, false])('sends what the form holds: %s', (inOrder) => {
    expect(sentFor(sectioned(inOrder))?.inOrder).toBe(inOrder);
  });
});
