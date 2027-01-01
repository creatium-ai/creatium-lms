'use client';

import type { CaptionLanguage, Playback } from '@open-lms/contracts';
import { createContext, useContext, type ReactNode } from 'react';
import type { MyItem, MyOutline } from '../../_api/my-outline';
import { explainPage } from '../_client/explain-page';
import {
  captionsAddress,
  confirmFinished,
  launchItem,
  launchPractice,
  mediaAddress,
  readItemPage,
  readOutline,
  renewPlayback,
  sendLaunchResult,
  sendProgress,
} from '../_client/learner-api';
import { sendPoll } from '../_client/poll';
import { coverOf } from '../_courses/cover';
import { coursePath, itemPath, MY_COURSES_PATH, MY_COURSES_TITLE } from '../_ui/routes';
import type { MessageKind } from '../_ui/state-copy';
import type { Place } from './outline-model';
import type { Playable } from './use-course';

/**
 * What the lessons of a course ask the server for, and where they link to. `at` is the address of
 * a lesson under its courses: `<course>/items/<item>`, or `<course>` alone.
 */
export interface LessonCalls {
  readOutline: typeof readOutline;
  launchItem: typeof launchItem;
  readItemPage: typeof readItemPage;
  /** Says a written lesson in short. Without it nobody is offered that. */
  explainPage?: typeof explainPage;
  /** Whether a learner can use the regular launch while lesson words are unavailable. */
  startWithoutPage?: true;
  confirmFinished: typeof confirmFinished;
  sendPoll: typeof sendPoll;
  sendProgress: typeof sendProgress;
  renewPlayback: typeof renewPlayback;
  /** Opens a coach or a roleplay. */
  launchPractice: typeof launchPractice;
  sendLaunchResult: typeof sendLaunchResult;
  /** The uploaded video itself. */
  mediaAddress: typeof mediaAddress;
  captionsAddress(playback: Playback, language: CaptionLanguage): string;
  /** A frame of the uploaded video, before anything plays. */
  stillAddress(at: string): string;
  coverOf: typeof coverOf;
  /** A picture in the words of a lesson. */
  pictureAddress(at: string, pictureId: string): string;
  /** Where the form is sent that opens a page on another site. */
  openAddress(at: string): string;
  coursePath: typeof coursePath;
  itemPath: typeof itemPath;
  /** Where someone goes from the course as a whole. */
  home: { title: string; href: string };
  /** Hears that the form was sent which opens a page on another site. */
  sentTo?: (lesson: Playable['course']) => void;
  /** Opens a lesson before its turn, and says how the course is then. Without it nobody can. */
  openAnyway?: (itemId: string) => (outline: MyOutline) => MyOutline;
  /** Why a lesson does not open here, in place of its player. */
  whyNotHere?: (item: MyItem) => string | null;
  /** The course is the learner's own, so finishing it can give them a certificate. */
  earns?: boolean;
  /** Said with every lesson. */
  noteOn?: (place: Place) => ReactNode;
  /** In place of the usual words of a message. */
  words?: Partial<Record<MessageKind, string>>;
  /** In place of what the players say, by their usual words. */
  instead?: ReadonlyMap<string, string>;
  /** Hears that a package was closed, or opened in a tab of its own, whose end nobody hears of. */
  closed?: (lesson: Playable['course']) => void;
}

/** Of a learner, in a course of their own. */
export const LEARNER_CALLS: LessonCalls = {
  earns: true,
  readOutline,
  launchItem,
  readItemPage,
  explainPage,
  startWithoutPage: true,
  confirmFinished,
  sendPoll,
  sendProgress,
  renewPlayback,
  launchPractice,
  sendLaunchResult,
  mediaAddress,
  captionsAddress: ({ videoId }, language) => captionsAddress(videoId, language),
  stillAddress: (at) => `/learner-api/media/courses/${at}/preview`,
  coverOf,
  pictureAddress: (at, pictureId) => `/learner-api/me/courses/${at}/pictures/${pictureId}`,
  openAddress: (at) => `/learner-api/me/courses/${at}/open`,
  coursePath,
  itemPath,
  home: { title: MY_COURSES_TITLE, href: MY_COURSES_PATH },
};

const CallsContext = createContext(LEARNER_CALLS);

/** Around lessons that are not a learner's own, such as those an author looks at. */
export const CallsFrom = CallsContext.Provider;

export const useCalls = (): LessonCalls => useContext(CallsContext);
