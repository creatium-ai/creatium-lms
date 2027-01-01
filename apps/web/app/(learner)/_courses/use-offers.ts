import { useRouter } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { MyCourse } from '../../_api/my-course';
import { fetchOffers } from '../_client/offers';
import type { CourseRow } from './course-row';
import {
  isAsking,
  NO_OFFERS,
  rowOfOffer,
  type CourseOffer,
  type Enroll,
  type EnrollAnswer,
  type OfferList,
  type ShownOffer,
  type WayNow,
} from './offers';
import { useListPages, type ListPages, type PagedList } from './use-list-pages';

type State = Exclude<EnrollAnswer, 'refused' | WayNow> | 'waiting' | null;

const WAYS: ReadonlySet<unknown> = new Set<WayNow>([
  'ask',
  'waitlist',
  'requested',
  'waitlisted',
  'open',
  'code',
]);
const isWay = (answer: EnrollAnswer): answer is WayNow => WAYS.has(answer);

type States = Readonly<Record<string, State>>;

const OFFERS: PagedList<CourseOffer> = {
  read: (cursor) => fetchOffers(cursor),
  keyOf: ({ id }) => id,
};

/**
 * Back from a course, the browser shows this list as it was read before the person enrolled in it.
 * What they enrolled in from that list, and the pages they had read of it, are kept here for as
 * long as the list itself is.
 */
const enrolledFrom = new WeakMap<OfferList, States>();
const readFrom = new WeakMap<OfferList, OfferList>();
/** The same for what they asked for, or took back. A newer list knows that itself. */
const waysFrom = new WeakMap<OfferList, Readonly<Record<string, WayNow>>>();

const wayFrom = (offers: OfferList, { id, way }: CourseOffer): WayNow | undefined =>
  waysFrom.get(offers)?.[id] ?? way;

function useOfferPages(first: OfferList) {
  const read = useListPages(first, OFFERS, readFrom.get(first));
  const { items, cursor } = read.pages;
  useEffect(() => {
    readFrom.set(first, { items, nextCursor: cursor });
  }, [first, items, cursor]);
  return read;
}

/** A new list knows better than an old refusal. What they enrolled in, or wait for, stays. */
const withoutRefusals = (states: States): States =>
  Object.fromEntries(
    Object.entries(states).filter(([, state]) => state !== 'failed' && state !== 'unavailable'),
  );

interface Enrolling {
  offers: OfferList;
  /** Every course read so far, also those of later pages. */
  items: readonly CourseOffer[];
  enroll: Enroll | undefined;
}

/** Goes on, or takes back what they asked for. */
function send({ offers, items }: Enrolling, enroll: Enroll, id: string): Promise<EnrollAnswer> {
  const offer = items.find((one) => one.id === id);
  const isLeaving = offer !== undefined && isAsking(wayFrom(offers, offer));
  return (isLeaving ? enroll(id, true) : enroll(id)).catch(() => 'failed' as const);
}

const isJoin = (answer: EnrollAnswer) => answer === 'enrolled' || typeof answer === 'object';

/** Back can restore the original list even after a different list has appeared. */
function remember(
  offers: OfferList,
  current: OfferList | null,
  id: string,
  answer: EnrollAnswer,
): State {
  if (isWay(answer)) {
    waysFrom.set(offers, { ...waysFrom.get(offers), [id]: answer });
    return null;
  }
  if (isJoin(answer)) {
    enrolledFrom.set(offers, { ...enrolledFrom.get(offers), [id]: answer });
    if (current !== null && current !== offers) {
      enrolledFrom.set(current, { ...enrolledFrom.get(current), [id]: answer });
    }
  }
  return answer === 'refused' ? 'failed' : answer;
}

function useCurrentOffers(offers: OfferList) {
  const current = useRef<OfferList | null>(offers);
  useLayoutEffect(() => {
    current.current = offers;
    return () => {
      current.current = null;
    };
  }, [offers]);
  return current;
}

/** Whoever moved on keeps the focus where they went. */
function canMoveFocus(button: HTMLElement, changed: boolean): boolean {
  return (
    !changed && (document.activeElement === button || document.activeElement === document.body)
  );
}

/** Enrolls once for each course, however often the button is pressed. */
function useEnroll(given: Enrolling) {
  const { offers, enroll } = given;
  const current = useCurrentOffers(offers);
  const router = useRouter();
  const pending = useRef(new Set<string>());
  const [states, setStates] = useState<States>(() => enrolledFrom.get(offers) ?? {});
  const [list, setList] = useState(offers);
  const [answered, setAnswered] = useState<{ id: string } | null>(null);
  if (offers !== list) {
    setList(offers);
    setStates(withoutRefusals);
  }
  const join = async (id: string, button: HTMLElement): Promise<void> => {
    if (enroll === undefined || pending.current.has(id)) {
      return;
    }
    const mark = (state: State) => setStates((now) => ({ ...now, [id]: state }));
    pending.current.add(id);
    mark('waiting');
    const answer = await send(given, enroll, id);
    pending.current.delete(id);
    const state = remember(offers, current.current, id, answer);
    if (current.current === null) {
      return;
    }
    const changed = current.current !== offers;
    if (canMoveFocus(button, changed)) {
      setAnswered({ id: typeof answer === 'string' ? id : answer.key });
    }
    // A new list can have different choices. Keep confirmed joins and reread the rest.
    const reread = changed && !isJoin(answer);
    mark(reread ? null : state);
    if (reread || answer === 'refused') {
      router.refresh();
    }
  };
  return { states, answered, join };
}

/** The button goes away once it is answered, so the focus moves to what is there instead. */
function useFocusAnswered(root: RefObject<HTMLElement | null>, answered: { id: string } | null) {
  useEffect(() => {
    if (answered !== null) {
      const row = root.current?.querySelector<HTMLElement>(`[data-course="${answered.id}"]`);
      const target = row?.querySelector<HTMLElement>('a, [tabindex], button');
      if (row && !target) {
        // A completed course taken offline has no link.
        row.tabIndex = -1;
      }
      (target ?? row)?.focus();
    }
  }, [answered, root]);
}

export interface Offers {
  /** False when the company offers nothing: the page has no word about it then. */
  any: boolean;
  shown: ShownOffer[];
  /** What is read of them so far, and the way to more. */
  pages: ListPages<CourseOffer>;
  more: (button: HTMLButtonElement) => void;
  /** Those the person enrolled in on this page. */
  joined: CourseRow[];
  join: (id: string, button: HTMLElement) => Promise<void>;
  /** They choose what to show: "Not enrolled" loses what they enrolled in until now. */
  settle: () => void;
}

interface OffersGiven {
  root: RefObject<HTMLElement | null>;
  offers?: OfferList;
  enroll?: Enroll;
  /** The person's own courses read so far. Each of them shows once. */
  own: readonly (MyCourse | null | undefined)[];
}

/** The courses to enroll in, each at the same place for as long as the page is open. */
export function useOffers({ root, offers = NO_OFFERS, enroll, own }: OffersGiven): Offers {
  const { pages, more } = useOfferPages(offers);
  const { states, answered, join } = useEnroll({ offers, items: pages.items, enroll });
  const [old, setOld] = useState<ReadonlySet<string>>(new Set());
  useFocusAnswered(root, answered);
  const owned = new Set(own.map((item) => item?.course.id));
  const shown = pages.items
    .filter(({ id }) => !owned.has(id))
    .map((offer) => {
      const state = states[offer.id];
      const result = state === 'enrolled' ? rowOfOffer(offer) : state;
      return result !== null && typeof result === 'object'
        ? { ...offer, state: null, row: result, isOld: old.has(offer.id) }
        : { ...offer, way: wayFrom(offers, offer), state: result ?? null, row: null, isOld: false };
    });
  const joined = shown.flatMap(({ row }) => row ?? []);
  return {
    any: pages.items.length > 0,
    shown,
    pages,
    more,
    joined,
    join,
    settle: () => setOld(new Set(joined.map(({ courseId }) => courseId))),
  };
}
