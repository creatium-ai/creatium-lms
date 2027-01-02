import { useEffect, useState, type JSX, type RefObject } from 'react';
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
  // A list keeps its last added page while the other loads. Only announce newly appended rows.
  const [last, setLast] = useState({ own, offers, said: '' });
  if (own !== last.own || offers !== last.offers) {
    const count = own.items.length;
    const offered = offers.items.length;
    const said = [
      own.items !== last.own.items && own.firstAdded >= 0
        ? `Loaded ${count} enrolled ${count === 1 ? 'course' : 'courses'}.`
        : '',
      offers.items !== last.offers.items && offers.firstAdded >= 0
        ? `Loaded ${offered} course ${offered === 1 ? 'offer' : 'offers'}.`
        : '',
    ];
    setLast({ own, offers, said: said.join(' ').trim() });
  }
  return <VisuallyHidden role="status">{last.said}</VisuallyHidden>;
}
