import { COVER_PHOTOS, type CoverPhoto } from '@open-lms/contracts';
import deskForest from './photos/desk-forest.webp';
import deskSunset from './photos/desk-sunset.webp';
import laptopWindow from './photos/laptop-window.webp';
import notebookWindow from './photos/notebook-window.webp';
import phoneNotes from './photos/phone-notes.webp';
import teamTable from './photos/team-table.webp';
import twoPeopleNotes from './photos/two-people-notes.webp';
import twoPeoplePlans from './photos/two-people-plans.webp';

export interface Photo {
  /** What is stored for a course that was given it. */
  name: CoverPhoto;
  src: string;
  /** What is in it, for someone who cannot see it. */
  shows: string;
  /** What stays in view where the frame is not as wide as the photo, when that is not its middle. */
  at?: string;
}

const FILES: Readonly<Record<CoverPhoto, readonly [{ src: string }, shows: string]>> = {
  'two-people-plans': [twoPeoplePlans, 'Two people at a table with plans'],
  'desk-forest': [deskForest, 'A woman at a laptop, with a forest outside'],
  'notebook-window': [notebookWindow, 'A woman with a notebook by a window'],
  'team-table': [teamTable, 'A team laughing around a table'],
  'two-people-notes': [twoPeopleNotes, 'Two people talking over notes'],
  'desk-sunset': [deskSunset, 'A desk with a city at sunset'],
  'phone-notes': [phoneNotes, 'A woman on the phone, taking notes'],
  'laptop-window': [laptopWindow, 'A man at a laptop at sunset'],
};

/** The people in these are to one side: the middle of the photo would cut a face in half. */
const AT: Readonly<Partial<Record<CoverPhoto, string>>> = {
  'desk-sunset': '100% 40%',
  'notebook-window': '80% 40%',
  'laptop-window': '30% 40%',
};

/** What a course can be given, and what one without a picture of its own shows one of. */
export const DEFAULT_PICTURES: readonly Photo[] = COVER_PHOTOS.map((name) => {
  const [{ src }, shows] = FILES[name];
  return { name, src, shows, at: AT[name] };
});
