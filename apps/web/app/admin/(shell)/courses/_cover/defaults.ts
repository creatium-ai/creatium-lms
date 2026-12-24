import deskForest from './photos/desk-forest.webp';
import deskSunset from './photos/desk-sunset.webp';
import laptopWindow from './photos/laptop-window.webp';
import notebookWindow from './photos/notebook-window.webp';
import phoneNotes from './photos/phone-notes.webp';
import teamTable from './photos/team-table.webp';
import twoPeopleNotes from './photos/two-people-notes.webp';
import twoPeoplePlans from './photos/two-people-plans.webp';

/** What a course with no picture of its own is given one of. Which ones they are is free to change. */
export const DEFAULT_PICTURES: readonly string[] = [
  twoPeoplePlans,
  deskForest,
  notebookWindow,
  teamTable,
  twoPeopleNotes,
  deskSunset,
  phoneNotes,
  laptopWindow,
].map((picture) => picture.src);
