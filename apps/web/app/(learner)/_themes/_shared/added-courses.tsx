import { useEffect, type JSX, type RefObject } from 'react';
import { VisuallyHidden } from '../../../admin/_ui/parts';
import type { CoursePages } from '../../_courses/use-course-pages';

function focus(target: HTMLElement | null): void {
  if (target && !(target instanceof HTMLAnchorElement)) {
    target.tabIndex = -1;
  }
  target?.focus();
}

/** Moves focus to the first course a new page added that is on screen, or itself when it is no link. */
export function useFocusAdded(root: RefObject<HTMLElement | null>, pages: CoursePages): void {
  const { firstAdded, focusAfterEmptyLast, items } = pages;
  useEffect(() => {
    if (firstAdded < 0) {
      if (focusAfterEmptyLast && document.activeElement === document.body) {
        focus(root.current);
      }
      return;
    }
    const added = new Set(items.slice(firstAdded).map((item) => item.enrolmentId));
    const rows = [...(root.current?.querySelectorAll<HTMLElement>('[data-course]') ?? [])];
    const row = rows.find((each) => added.has(each.dataset.course ?? ''));
    focus(row?.querySelector<HTMLElement>('a') ?? row ?? root.current);
    // A page adds its courses at once, so where they start changes whenever they do.
  }, [firstAdded, focusAfterEmptyLast]);
}

/** Says how many courses there are once more of them came. */
export function Shown({ pages }: { pages: CoursePages }): JSX.Element {
  return (
    <VisuallyHidden role="status">
      {pages.firstAdded >= 0 ? `Showing ${pages.items.length} courses.` : ''}
    </VisuallyHidden>
  );
}
