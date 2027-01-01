import type { MyItem, MyOutline } from '../../_api/my-outline';
import { isOwnDay, visibleModules, waitsForOf } from '../_course/outline-model';
import { accessOf } from '../_courses/access';
import { percentOfAll, percentSoFar, shareSoFar } from '../../admin/_ui/percent';
import { coverOf } from '../_courses/cover';
import { durationText, itemLabel } from '../_courses/course-row';
import { dueOfCourse } from '../_courses/path-groups';
import { itemPath } from '../_ui/routes';
import type { Course, CourseItem } from './model';
import { completedOn } from '../_courses/completed-on';

const FULL = 100;

/** Only for what has a length. The share that is done counts the seconds that were seen. */
function leftOf({ state, durationSeconds, attempt }: MyItem): string | undefined {
  if (state === 'completed' || durationSeconds === null) {
    return undefined;
  }
  const seen = attempt?.progress ?? 0;
  const left = durationText(Math.ceil(durationSeconds * (1 - seen)));
  return left !== null && seen > 0 ? `${left} left` : (left ?? undefined);
}

/** Where the course's own picture and its lessons are. */
interface Places {
  itemPath: typeof itemPath;
  coverOf: typeof coverOf;
}

/** What a lesson waits for. Once access ended nothing opens, so nothing waits either. */
function waitingOf(item: MyItem): Partial<CourseItem> {
  const { opensAfter, opensAt } = item;
  if (!opensAfter) {
    return opensAt ? { opensAt, ownDay: true } : {};
  }
  const { title, condition, alternatives } = opensAfter;
  const words = alternatives?.length === 0 ? condition : `Opens when ${condition}`;
  return {
    opensAfter: title,
    waitsFor: waitsForOf(item),
    ...(opensAfter.opensAt && { opensAt: opensAfter.opensAt, ownDay: isOwnDay(opensAfter) }),
    ...(condition && { condition: words }),
  };
}

/** What its author set: that nobody has to take it, and what is written before it. */
const marksOf = ({ optional, textAbove }: MyItem) => ({
  ...(optional && { optional: true }),
  ...(textAbove && { textAbove }),
});

const toItem = (
  { courseId, ended }: MyOutline,
  item: MyItem,
  places: Pick<Places, 'itemPath'>,
): CourseItem => ({
  id: item.id,
  title: item.title,
  ...marksOf(item),
  kind: [itemLabel(item), durationText(item.durationSeconds)].filter(Boolean).join(' · '),
  done: item.state === 'completed',
  started: item.state === 'in_progress',
  progress: item.state === 'completed' ? 1 : shareSoFar(item.attempt?.progress ?? 0),
  left: leftOf(item),
  href: places.itemPath(courseId, item.id),
  ...(!ended && waitingOf(item)),
});

/** Null while one of them has no length: a total without it would be too short. */
function totalOf(items: readonly MyItem[]): string | null {
  const lengths = items.map((item) => item.durationSeconds ?? 0);
  return lengths.includes(0) ? null : durationText(lengths.reduce((sum, one) => sum + one, 0));
}

/**
 * How far. A finished course counts its lessons, as some can have been added since. One that was
 * marked as completed by hand is done, whatever was opened.
 */
function percentOf({ state, completedByHand, itemCounts, attempt }: MyOutline): number {
  if (state !== 'completed') {
    return percentSoFar(attempt?.progress ?? 0);
  }
  const { completed, total } = itemCounts;
  return completedByHand || total === 0 ? FULL : percentOfAll(completed, total);
}

/** A course made of modules, as the API tells it, for the theme's course screen. */
export function toCourse(
  outline: MyOutline,
  summary: string | null,
  places: Places = { itemPath, coverOf },
): Course {
  const { courseId, title, dueAt, modules } = outline;
  const due = dueOfCourse(outline, outline.state === 'completed');
  return {
    id: courseId,
    title,
    summary,
    objectives: outline.objectives,
    duration: totalOf(modules.flatMap(({ items }) => items)),
    cover: places.coverOf({ ...outline, id: courseId }),
    due: outline.ended || outline.renewing ? null : (due?.at ?? dueAt),
    access: accessOf(outline),
    overdue: due?.overdue,
    certificateAt: null,
    // While the certificate is renewed the first completion stays, and the lessons are to do.
    ...(outline.renewing
      ? { finishedOn: null, renewing: true }
      : { finishedOn: completedOn(outline) }),
    marked: outline.completedByHand,
    percent: percentOf(outline),
    ...(outline.outlineLayout && { outlineLayout: outline.outlineLayout }),
    // Where there is an order it is the lessons that wait, never a whole module.
    modules: visibleModules(modules).map(({ id, title: name, items, textBelow }) => ({
      id,
      title: name ?? title,
      opensAfter: null,
      items: items.map((item) => toItem(outline, item, places)),
      ...(textBelow && { textBelow }),
    })),
  };
}
