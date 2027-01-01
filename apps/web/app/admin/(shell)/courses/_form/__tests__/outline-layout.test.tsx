import type { OutlineLayout } from '@open-lms/contracts';
import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { aCourse } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { checkForm, rulesOf, valuesOf } from '../course-form';
import { CourseFields } from '../CourseFields';
import { withTheirs } from '../their-changes';

const ofModules = (outlineLayout?: OutlineLayout) =>
  aCourse({ content: null, moduleCounts: { modules: 2, items: 3 }, outlineLayout });
const sentFor = (course: ReturnType<typeof aCourse>) => {
  const checked = checkForm(valuesOf(course), rulesOf(course));
  return checked.ok ? checked.body : undefined;
};
const GROUP = { name: 'How learners see the lessons' };
const choice = (name: string) => screen.getByRole('radio', { name });
const chosen = () => screen.getByRole('radio', { checked: true });

function show(course: ReturnType<typeof aCourse>) {
  const set = vi.fn();
  const form = { values: valuesOf(course), rules: rulesOf(course) };
  renderInTheme(<CourseFields {...form} errors={{}} set={set} disabled={false} />);
  return set;
}

afterEach(cleanup);

describe('how learners see the lessons of a course', () => {
  it('starts as the list of modules, and says where it changes nothing', async () => {
    const set = show(ofModules());
    expect(screen.getByRole('radiogroup', GROUP)).toBeTruthy();
    expect(chosen()).toBe(choice('List of modules'));
    expect(screen.getByText('The Room look keeps its own list and does not change.')).toBeTruthy();
    await userEvent.click(choice('One module at a time'));
    expect(set).toHaveBeenCalledWith({ outlineLayout: 'one_module' });
  });

  it('shows and sends what is saved', () => {
    show(ofModules('lessons'));
    expect(chosen()).toBe(choice('All lessons in one list'));
    expect(sentFor(ofModules('lessons'))?.outlineLayout).toBe('lessons');
  });

  it('is not there for a course that is a single thing, and nothing about it is sent', () => {
    show(aCourse());
    expect(screen.queryByRole('radiogroup', GROUP)).toBeNull();
    expect(sentFor(aCourse())?.outlineLayout).toBeUndefined();
  });

  it('is named where somebody else chose another one meanwhile', () => {
    const seen = (layout: OutlineLayout) => ({ initial: valuesOf(ofModules(layout)), file: null });
    const typed = valuesOf(ofModules('one_module'));
    const kept = withTheirs(seen('modules'), typed, seen('lessons'));
    expect(kept.values.outlineLayout).toBe('one_module');
    expect(kept.clashes).toEqual([
      { label: 'How learners see the lessons', theirs: '“All lessons in one list”' },
    ]);
  });
});
