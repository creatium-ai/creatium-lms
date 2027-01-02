'use client';

import { createContext, useContext, type ComponentType, type JSX, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { MyOutline } from '../../_api/my-outline';
import type { PathDue } from '../_courses/path-groups';
import type { Playable } from './use-course';

export interface LessonBarProps {
  title: string;
  href: string;
  lesson: Playable['course'];
  outline?: MyOutline;
}

/** Optional places and styles for a theme that keeps the shared player and navigation. */
interface LessonParts {
  Bar?: ComponentType<LessonBarProps>;
  sheet?: HTMLElement | null;
  listIcon?: ReactNode;
  column?: string;
  titleRow?: string;
  practice?: string;
  stage?: string;
  poster?: string;
  Picture?: ComponentType<{ picture: string; title: string }>;
}

const Parts = createContext<LessonParts>({});
export const LessonPartsProvider = Parts.Provider;
export const useLessonParts = (): LessonParts => useContext(Parts);

export interface LessonFrameProps {
  title: string;
  lesson: Playable;
  /** When the course has to be done, where this lesson is all of it. */
  due?: PathDue | null;
  /** Where the lesson was opened from. */
  back: { title: string; href: string };
  /** The player. */
  children: ReactNode;
  /** The learner's own notes on it. */
  notes?: ReactNode;
  /** What comes after the lesson, under everything else. */
  after?: ReactNode;
}

type LessonFrame = ComponentType<LessonFrameProps>;

const FrameContext = createContext<LessonFrame | null>(null);
// Undefined outside a frame; null until the place is on the page.
const UnderContext = createContext<HTMLElement | null | undefined>(undefined);

/** Around the lessons of a theme that shows nothing but the player, in a frame of its own. */
export const LessonsIn = (props: { frame: LessonFrame; children: ReactNode }): JSX.Element => (
  <FrameContext value={props.frame}>{props.children}</FrameContext>
);

export const useLessonFrame = (): LessonFrame | null => useContext(FrameContext);

/** For a frame: where the buttons of its player go that belong under it. */
export const UnderFrame = UnderContext.Provider;

/** A button that stands under the frame, or in the player where there is no frame. */
export function Under({ children }: { children: ReactNode }): ReactNode {
  const place = useContext(UnderContext);
  if (place === undefined) {
    return children;
  }
  return place === null ? null : createPortal(children, place);
}
