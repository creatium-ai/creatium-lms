import type { CourseGroups } from '@open-lms/contracts';
import type { ChosenAmong } from './learner-filter';

type Listed = { id: string; name: string }[];

const asChosen = (list: Listed, kind: ChosenAmong['kind'], place: string): ChosenAmong[] =>
  list.map(({ id, name }) => ({ kind, id, name, place, below: false }));

/** The groups and sets of a course as the filter of its people has them. */
export const chosenIn = ({ groups, sets }: CourseGroups): ChosenAmong[] => [
  ...asChosen(groups, 'coursegroup', 'a group in this course'),
  ...asChosen(sets, 'groupset', 'a set of groups in this course'),
];
