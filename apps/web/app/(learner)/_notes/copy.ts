import { MAX_NOTE_LENGTH, MAX_NOTES } from '@open-lms/contracts';
import type { SaveStatus } from './note-draft';

const count = (value: number): string => value.toLocaleString('en-US');

export const NOTES_COPY = {
  title: 'Notes',
  all: 'My notes',
  field: 'Your note',
  placeholder: 'Write a note',
  onlyYou: 'Only you can see your notes.',
  more: 'New note',
  edit: 'Edit',
  done: 'Done',
  remove: 'Delete',
  keep: 'Keep it',
  ask: 'Delete this note?',
  askMore: 'This cannot be undone.',
  loading: 'Loading your notes...',
  notLoaded: 'Your notes could not be loaded.',
  again: 'Try again',
  changed: 'This note was changed somewhere else, such as in another tab.',
  there: 'It says there:',
  both: 'Keep both',
  theirs: 'Use that one',
  saveAgain: 'Save it again',
  letGo: 'Leave it deleted',
  unsaved: 'Your note is not saved',
  copy: 'Copy note',
  close: 'Close',
  notRemoved: 'The note is not deleted. Try again.',
  changedFirst: 'This note was changed somewhere else. Read it before you delete it.',
  search: 'Search my notes',
  nothing: 'No notes yet. Open a lesson and choose Notes to write one.',
  noMatch: 'No note has these words.',
  others: 'Other notes',
  othersWhy: 'From courses or lessons you can no longer see.',
} as const;

/** One line under the field. */
export const STATUS_TEXT: Record<Exclude<SaveStatus, 'too_long' | 'changed'>, string> = {
  idle: '',
  saving: 'Saving...',
  saved: 'Saved',
  retrying: 'Not saved yet. Trying again.',
  empty: 'An empty note is not saved. Your last words are still kept.',
  deleted: 'This note was deleted somewhere else.',
  full: `You have ${count(MAX_NOTES)} notes, which is the most. Delete one to save this.`,
  closed: 'This lesson is closed now, so this note cannot be saved. Copy it if you need it.',
  signed_out: 'You are signed out. Copy this note, then sign in again.',
  failed: 'This note could not be saved. Copy it if you need it.',
};

export const statusText = (status: SaveStatus): string =>
  status === 'too_long' || status === 'changed' ? '' : STATUS_TEXT[status];

export const tooLongText = (length: number): string =>
  `${count(length)} of ${count(MAX_NOTE_LENGTH)} characters. Shorten it to save.`;

export const atText = (clock: string): string => `At ${clock}`;
export const goToText = (clock: string): string => `Go to ${clock} in the video`;
