import {
  NewBadgeBody,
  type Badge,
  type BadgeGoal,
  type BadgePictureBody,
  type BadgeShape,
} from '@open-lms/contracts';
import { badgePictureAddress } from '../../../../../_badges/picture-address';
import { DELETED, WRONG } from '../_copy';

export interface Finished {
  id: string;
  title: string;
}

/** A badge as it stands in the form. The course and the path are both kept while one is chosen. */
export interface BadgeDraft {
  name: string;
  about: string;
  shape: BadgeShape;
  /** The address of the company's own picture, as it is or as it was chosen here. */
  picture: string | null;
  /** What a save says of it. Missing: nothing, so it stays. Null: take it away. */
  newPicture?: BadgePictureBody | null;
  active: boolean;
  kind: BadgeGoal['kind'];
  course: Finished | null;
  path: Finished | null;
}

export type DraftErrors = Partial<Record<'name' | 'about' | 'goal', string>>;

const EMPTY: BadgeDraft = {
  name: '',
  about: '',
  shape: 'round',
  picture: null,
  active: true,
  kind: 'course',
  course: null,
  path: null,
};

export function draftOf(badge: Badge | null): BadgeDraft {
  if (badge === null) {
    return EMPTY;
  }
  const { name, about, shape, active, goal } = badge;
  const picture = badgePictureAddress(badge.picture);
  const words = { ...EMPTY, picture, name, about, shape, active, kind: goal.kind };
  // A course that was deleted has no title. It stays until another is chosen, so that the badge can
  // still be renamed or turned off.
  return goal.kind === 'hand'
    ? words
    : { ...words, [goal.kind]: { id: goal.id, title: goal.title ?? DELETED } };
}

/** Null while the course or the path is not chosen. */
export function goalOf({ kind, course, path }: BadgeDraft): BadgeGoal | null {
  if (kind === 'hand') {
    return { kind };
  }
  const finished = kind === 'course' ? course : path;
  return finished && { kind, id: finished.id };
}

/** What is wrong before anything is sent. */
export function errorsOf(draft: BadgeDraft): DraftErrors {
  const { name, about } = NewBadgeBody.shape;
  const isChosen = draft.kind === 'hand' || goalOf(draft) !== null;
  return {
    ...(name.safeParse(draft.name).success ? {} : { name: WRONG.name }),
    ...(about.safeParse(draft.about).success ? {} : { about: WRONG.about }),
    ...(isChosen ? {} : { goal: draft.kind === 'path' ? WRONG.path : WRONG.course }),
  };
}

export const givenOf = (draft: BadgeDraft) => ({
  name: draft.name,
  about: draft.about,
  shape: draft.shape,
  ...(draft.newPicture === undefined ? {} : { picture: draft.newPicture }),
  goal: goalOf(draft),
});

/** Whether a save makes another course or path give a badge that is there already. */
export function hasNewGoal(badge: Badge | null, draft: BadgeDraft): boolean {
  const goal = goalOf(draft);
  if (badge === null || goal === null || goal.kind === 'hand') {
    return false;
  }
  return badge.goal.kind === 'hand' || badge.goal.id !== goal.id;
}
