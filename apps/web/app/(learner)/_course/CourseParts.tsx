'use client';

import { ChevronLeftIcon, Notice } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX } from 'react';
import type { AuthPaths } from '../../admin/_ui/StateActions';
import { LearnerMessage, type LearnerMessageProps } from '../_ui/LearnerMessage';
import { MY_COURSES_PATH, MY_COURSES_TITLE } from '../_ui/routes';
import { useCalls } from './calls';
import { Back, MidwayRoot, OneLine } from './CourseView.styles';
import { useLessonParts, type LessonBarProps } from './look';
import { midwayWords, type Midway } from './midway';

interface MidwayMessageProps extends Pick<LearnerMessageProps, 'course'> {
  midway: Midway;
  paths: AuthPaths;
  /** When the person's access ends, as the page last heard it. */
  endsAt?: string;
}

/** What is on screen stopped being available while the learner was in it; the message takes focus. */
export function MidwayMessage({ midway, paths, course, endsAt }: MidwayMessageProps): JSX.Element {
  const { home, words } = useCalls();
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => root.current?.focus(), []);
  return (
    <MidwayRoot ref={root} tabIndex={-1} data-midway>
      <LearnerMessage
        kind={midway.kind}
        requestId={midway.requestId}
        body={words?.[midway.kind] ?? midwayWords(midway, endsAt)}
        course={course ?? home}
        {...paths}
      />
    </MidwayRoot>
  );
}

/** Whether opening a page of this course again could work: a closed or withdrawn one says why. */
export const canTryAgain = (course: { available: boolean; ended?: boolean }): boolean =>
  course.available && !course.ended;

/** Says the page did not open, once: a reload or a bookmark of this address does not repeat it. */
export function OpenFailed(): JSX.Element {
  // Null, not the state Next keeps there: only then does the router take the new address too.
  useEffect(() => window.history.replaceState(null, '', window.location.pathname), []);
  return <Notice tone="warning">The page could not be opened. Try again.</Notice>;
}

interface BackLinkProps extends Partial<Pick<LessonBarProps, 'lesson' | 'outline'>> {
  title?: string;
  href?: string;
}

export function BackLink({
  title = MY_COURSES_TITLE,
  href = MY_COURSES_PATH,
  lesson,
  outline,
}: BackLinkProps): JSX.Element {
  const { Bar } = useLessonParts();
  if (Bar && lesson) {
    return <Bar {...{ title, href, lesson, outline }} />;
  }
  return (
    <Back href={href} title={title}>
      <ChevronLeftIcon />
      <OneLine>{title}</OneLine>
    </Back>
  );
}
