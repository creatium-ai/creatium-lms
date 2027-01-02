import { COURSE_GROUP_LIMITS as LIMITS } from '@open-lms/contracts';
import type { Why } from './change';

export const GROUPS_COPY = {
  button: 'Groups',
  title: 'Groups in this course',
  none: 'No groups yet. Make one for each class, or split everyone evenly.',
  list: 'Groups',
  sets: 'Sets of groups',
  setsHint:
    'A set puts several groups under one name, to filter by all of them, or to let each do a lesson by itself.',
  newGroup: 'New group',
  newSet: 'New set',
  editGroup: 'Change group',
  editSet: 'Change set',
  split: 'Split evenly',
  name: 'Name',
  groupExample: 'Morning class',
  setExample: 'Day classes',
  nameMissing: 'Give it a name',
  search: 'Search people in this course',
  people: 'People in this course',
  nobody: 'Nobody in this course matches',
  more: 'Show more people',
  again: 'Try again',
  loading: 'Loading',
  back: 'Back',
  save: 'Save',
  saving: 'Saving',
  saved: 'Saved',
  deleted: 'Deleted',
  cancel: 'Cancel',
  deleteGroup: 'Delete group',
  deleteSet: 'Delete set',
  deleteGroupBody: 'Its people stay in the course, with all they did.',
  deleteSetBody: 'The groups in it stay as they are.',
  choose: 'Groups in this set',
  tooFew: 'Choose at least two groups',
  into: 'How many groups',
  intoExample: '2',
  intoWrong: `Type a number from 2 to ${LIMITS.groups}`,
  preview: 'Preview',
  previewed: 'Nothing is saved yet.',
  splitHint: 'Makes new groups of everyone in the course. Groups you have stay as they are.',
  tooManyPeople: `Change up to ${LIMITS.people} people at once`,
  addTo: 'Add to group',
  adding: 'Adding',
  add: 'Add',
  which: 'Group',
  chooseGroup: 'Choose a group',
  searchGroups: 'Search groups',
  aNewGroup: 'A new group',
} as const;

const WHY: Readonly<Record<Why, string>> = {
  name_taken: 'This course already has one with this name. Use another name.',
  too_many: `A course can have up to ${LIMITS.groups} groups.`,
  people_gone:
    'Somebody is not in this course any more, so nothing was saved. Close this and look again.',
  too_many_people: `This works for up to ${LIMITS.people} people.`,
  too_few_people: 'There are fewer people in the course than groups. Use a smaller number.',
  set_used:
    'A lesson in this course is for this set. Change the groups of the lesson, then delete the set.',
  changed: 'Someone else changed this, so nothing was saved. Go back and open it again.',
  signed_out: 'Your session has changed. Reload the page to sign in again.',
  forbidden: 'You can no longer change groups. Your roles may have changed.',
  gone: 'This is not there any more. Close this and look again.',
  unreachable: 'No answer came, so this may not be saved. Check your connection, then try again.',
  failed: 'This did not work. Try again.',
};

export const whyText = (why: Why): string => WHY[why];

export const peopleText = (count: number): string => (count === 1 ? '1 person' : `${count} people`);
export const groupsText = (count: number): string => (count === 1 ? '1 group' : `${count} groups`);
export const deleteTitle = (name: string): string => `Delete ${name}?`;
export const addTitle = (count: number): string => `Add ${peopleText(count)} to a group`;
export const addedText = (count: number, name: string): string =>
  `${peopleText(count)} added to ${name}.`;
