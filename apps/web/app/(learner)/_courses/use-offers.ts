import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type RefObject } from 'react';
import type { MyCourse } from '../../_api/my-course';
import type { CourseRow } from './course-row';
import {
  isAsking,
  rowOfOffer,
  type CourseOffer,
  type Enroll,
  type EnrollAnswer,
  type ShownOffer,
  type WayNow,
} from './offers';

type State = Exclude<EnrollAnswer, 'refused' | WayNow> | 'waiting' | null;

const WAYS: ReadonlySet<unknown> = new Set<WayNow>([
  'ask',
  'waitlist',
  'requested',
  'waitlisted',
  'open',
]);
const isWay = (answer: EnrollAnswer): answer is WayNow => WAYS.has(answer);

const NONE: readonly CourseOffer[] = [];

/**
 * Back from a course, the browser shows this list as it was read before the person enrolled in it.
 * What they enrolled in from that list is kept here for as long as the list itself is.
 */
const enrolledFrom = new WeakMap<readonly CourseOffer[], Readonly<Record<string, State>>>();
/** The same for what they asked for, or took back. A newer list knows that itself. */
const waysFrom = new WeakMap<readonly CourseOffer[], Readonly<Record<string, WayNow>>>();

const wayFrom = (offers: readonly CourseOffer[], { id, way }: CourseOffer): WayNow | undefined =>
  waysFrom.get(offers)?.[id] ?? way;

/** Goes on, or takes back what they asked for. */
function send(offers: readonly CourseOffer[], enroll: Enroll, id: string): Promise<EnrollAnswer> {
  const offer = offers.find((one) => one.id === id);
  const isLeaving = offer !== undefined && isAsking(wayFrom(offers, offer));
  return (isLeaving ? enroll(id, true) : enroll(id)).catch(() => 'failed' as const);
}

/** Enrolls once for each course, however often the button is pressed. */
function useEnroll(offers: readonly CourseOffer[], enroll: Enroll | undefined) {
  const router = useRouter();
  const pending = useRef(new Set<string>());
  const [states, setStates] = useState(() => enrolledFrom.get(offers) ?? {});
  const [answered, setAnswered] = useState<{ id: string } | null>(null);
  const join = async (id: string, button: HTMLElement): Promise<void> => {
    if (enroll === undefined || pending.current.has(id)) {
      return;
    }
    const mark = (state: State) => setStates((now) => ({ ...now, [id]: state }));
    pending.current.add(id);
    mark('waiting');
    const answer = await send(offers, enroll, id);
    pending.current.delete(id);
    // Whoever moved on keeps the focus where they went.
    if ([button, document.body].includes(document.activeElement as HTMLElement)) {
      setAnswered({ id: typeof answer === 'string' ? id : answer.key });
    }
    if (answer === 'refused') {
      // The page itself says what is wrong with the account.
      mark('failed');
      router.refresh();
      return;
    }
    if (isWay(answer)) {
      waysFrom.set(offers, { ...waysFrom.get(offers), [id]: answer });
      mark(null);
      return;
    }
    mark(answer);
    if (answer === 'enrolled' || typeof answer === 'object') {
      enrolledFrom.set(offers, { ...enrolledFrom.get(offers), [id]: answer });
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
  /** Those the person enrolled in on this page. */
  joined: CourseRow[];
  join: (id: string, button: HTMLElement) => Promise<void>;
  /** They choose what to show: "Not enrolled" loses what they enrolled in until now. */
  settle: () => void;
}

interface OffersGiven {
  root: RefObject<HTMLElement | null>;
  offers?: readonly CourseOffer[];
  enroll?: Enroll;
  /** The person's own courses read so far. Each of them shows once. */
  own: readonly (MyCourse | null | undefined)[];
}

/** The courses to enroll in, each at the same place for as long as the page is open. */
export function useOffers({ root, offers = NONE, enroll, own }: OffersGiven): Offers {
  const { states, answered, join } = useEnroll(offers, enroll);
  const [old, setOld] = useState<ReadonlySet<string>>(new Set());
  useFocusAnswered(root, answered);
  const owned = new Set(own.map((item) => item?.course.id));
  const shown = offers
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
    any: offers.length > 0,
    shown,
    joined,
    join,
    settle: () => setOld(new Set(joined.map(({ courseId }) => courseId))),
  };
}
