import { useEffect, type JSX, type RefObject } from 'react';
import { VisuallyHidden } from '../../../admin/_ui/parts';
import type { MyCourse } from '../../../_api/my-course';
import type { CourseOffer } from '../../_courses/offers';
import type { ListPages } from '../../_courses/use-list-pages';

function focus(target: HTMLElement | null): void {
  if (target && !(target instanceof HTMLAnchorElement)) {
    target.tabIndex = -1;
  }
  target?.focus();
}

/** A last page removes Show more, leaving focus on the body unless the learner moved on. */
function movedOn(root: HTMLElement | null): boolean {
  const active = document.activeElement;
  return active !== document.body && active !== root?.querySelector('[data-more-courses]');
}

/** Moves focus to the first course a new page added that is on screen, or itself when it is no link. */
function useFocusAdded<T>(
  root: RefObject<HTMLElement | null>,
  pages: ListPages<T>,
  keyOf: (row: T) => string,
): void {
  const { firstAdded, focusAfterEmptyLast, items } = pages;
  useEffect(() => {
    if (firstAdded < 0) {
      if (focusAfterEmptyLast && document.activeElement === document.body) {
        focus(root.current);
      }
      return;
    }
    if (movedOn(root.current)) {
      return;
    }
    const added = new Set(items.slice(firstAdded).map(keyOf));
    const rows = [...(root.current?.querySelectorAll<HTMLElement>('[data-course]') ?? [])];
    const row = rows.find((each) => added.has(each.dataset.course ?? ''));
    focus(row?.querySelector<HTMLElement>('a') ?? row ?? root.current);
    // A page adds its courses at once, so where they start changes whenever they do.
  }, [firstAdded, focusAfterEmptyLast]);
}

/** Moves the focus and says what came, for the person's own courses and those they can join. */
export function useAdded(
  root: RefObject<HTMLElement | null>,
  own: ListPages<MyCourse>,
  offers: ListPages<CourseOffer>,
): JSX.Element {
  useFocusAdded(root, own, ({ enrolmentId }) => enrolmentId);
  useFocusAdded(root, offers, ({ id }) => id);
  const said = [
    own.firstAdded >= 0 ? `Showing ${own.items.length} courses.` : '',
    offers.firstAdded >= 0 ? 'More courses you can join are shown.' : '',
  ];
  return <VisuallyHidden role="status">{said.join(' ').trim()}</VisuallyHidden>;
}
