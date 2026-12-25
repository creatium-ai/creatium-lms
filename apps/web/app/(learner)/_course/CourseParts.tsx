'use client';

import { Notice } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX } from 'react';
import type { AuthPaths } from '../../admin/_ui/StateActions';
import { LearnerMessage, type LearnerMessageProps } from '../_ui/LearnerMessage';
import { MY_COURSES_PATH, MY_COURSES_TITLE } from '../_ui/routes';
import { AnyLength, Back, MidwayRoot } from './CourseView.styles';
import { BackIcon } from './lesson-icons';
import type { Midway } from './use-live';

interface MidwayMessageProps extends Pick<LearnerMessageProps, 'course'> {
  midway: Midway;
  paths: AuthPaths;
}

/** What is on screen stopped being available while the learner was in it; the message takes focus. */
export function MidwayMessage({ midway, paths, course }: MidwayMessageProps): JSX.Element {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => root.current?.focus(), []);
  return (
    <MidwayRoot ref={root} tabIndex={-1}>
      <LearnerMessage kind={midway.kind} requestId={midway.requestId} course={course} {...paths} />
    </MidwayRoot>
  );
}

/** Says the page did not open, once: a reload or a bookmark of this address does not repeat it. */
export function OpenFailed(): JSX.Element {
  // Null, not the state Next keeps there: only then does the router take the new address too.
  useEffect(() => window.history.replaceState(null, '', window.location.pathname), []);
  return <Notice tone="warning">The page could not be opened. Try again.</Notice>;
}

interface BackLinkProps {
  title?: string;
  href?: string;
}

export function BackLink({
  title = MY_COURSES_TITLE,
  href = MY_COURSES_PATH,
}: BackLinkProps): JSX.Element {
  return (
    <Back href={href}>
      <BackIcon size={16} strokeWidth={1.7} />
      <AnyLength>{title}</AnyLength>
    </Back>
  );
}
