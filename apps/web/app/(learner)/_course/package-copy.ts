import type { SeenAddon } from '@open-lms/contracts';
import type { Playable } from './use-course';

/** Why the content went away and the page is back at its start button. */
export type CoverNote = 'closed' | 'taken_over' | 'elsewhere' | 'expired' | 'ended' | 'refused';

/** Why a launch did not work, when pressing again may help or somebody else has to. */
export type LaunchProblem = 'offline' | 'busy' | 'not_set_up' | 'tools_off' | 'no_key';

export const START_LABEL: Readonly<Record<Playable['state'], string>> = {
  not_started: 'Start the course',
  in_progress: 'Continue the course',
  completed: 'Open the course again',
};

export const CONTINUE_HERE = 'Continue here';

export const HOW_IT_COUNTS =
  'The course keeps track of how far you are, and says when you have completed it.';

/** The same of a content package, in which nothing says how it goes. */
export const DONE_ON_OPEN = 'It counts as completed once you open it.';
/** The menu of one. */
export const PAGES = 'Pages';
/** Of a page no browser shows in a frame, such as a PDF. */
export const IN_NEW_TAB = 'Opens in a new tab';
export const STARTS_IN_TAB = 'This page opens in a new tab';

/** The same of an outside tool, which says nothing until its result. */
export const DONE_BY_TOOL = 'This course is done when the tool sends your result.';

/** Before it opens: whose page it is that they go to. */
export const opensAddon = ({ name, maker }: SeenAddon): string =>
  `It opens ${name}, made by ${maker}.`;

export const WAITS_FOR_TOOL =
  'Waiting for your result from the tool. It shows here when you come back to this page.';

/**
 * The attempt moved on and is not completed: a result that is not the last one, or only that the
 * lesson was opened on another device. So it claims neither.
 */
export const NOT_DONE_YET = 'This course is not done yet.';

interface Note {
  tone: 'info' | 'warning';
  text: string;
}

export const COVER_NOTE: Readonly<Record<CoverNote, Note>> = {
  closed: {
    tone: 'info',
    text: 'The course is closed. The progress shown here is what has been saved.',
  },
  taken_over: { tone: 'info', text: 'This course carried on in another tab.' },
  elsewhere: {
    tone: 'info',
    text: 'This course was opened again somewhere else, so it stopped here.',
  },
  expired: {
    tone: 'info',
    text: 'The course was open for too long, so it was closed. What was saved is kept. Open it again to carry on.',
  },
  ended: {
    tone: 'info',
    text: 'That session of the course had already finished. Open the course again to carry on.',
  },
  refused: {
    tone: 'warning',
    text: 'The course was closed because its latest work could not be saved. What was saved before is kept. Open it again to carry on.',
  },
};

/** Asked before content is closed whose latest work is not saved. */
export const CLOSE_QUESTION = {
  title: 'Close the course now?',
  waiting: 'Your latest work is not saved yet. If you close the course now, it may be lost.',
  too_large:
    'The course holds more than can be saved. If you close it now, your latest work in it is lost.',
  close: 'Close anyway',
  keep: 'Keep it open',
} as const;

export const LAUNCH_PROBLEM: Readonly<Record<LaunchProblem, string>> = {
  offline:
    'The course could not start, because the server did not answer. Check your connection, then try again.',
  busy: 'The course could not start. Try again.',
  not_set_up:
    'This server cannot play this kind of course yet. Tell the person who runs your courses.',
  tools_off:
    'This LMS cannot open a course of an outside tool at the moment. Tell the person who runs it.',
  /** Only in the preview of a course: a learner's launch needs no key. */
  no_key: 'Packages can’t be played in the preview until this LMS has an encryption key.',
};

/** Of content in a tab of its own. */
export const COME_BACK =
  'Keep this page open and come back to it when you are done. It shows how far you are.';
export const COMES_WITH_YOU =
  'Your progress here is brought up to date when you come back to this page.';

export const LOADING = 'The course is loading.';

export const STAGE_NOTE = {
  fullscreen: "Your browser couldn't switch to full screen. The course is still open here.",
  offline:
    'The connection is not working, so nothing is being saved right now. Keep this page open: saving carries on by itself once it works again.',
  /** Of content that tells this page nothing: whether it sends its work again is not known. */
  offline_untold:
    'The connection is not working, so your work may not be saved right now. Stop for now, and go on once the connection works again.',
  too_large:
    'The course holds more than can be saved, so your latest work in it is not saved. Tell the person who runs your courses.',
  slow: 'The course is taking longer than usual to load. If nothing appears, close the course and open it again.',
  finished: 'You have finished in the course, and your work is saved. You can close it now.',
} as const;
