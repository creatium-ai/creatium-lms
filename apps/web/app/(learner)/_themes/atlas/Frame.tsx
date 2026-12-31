'use client';

import { usePathname } from 'next/navigation';
import type { JSX } from 'react';
import { LEARNER_HOME, MY_COURSES_PATH } from '../../_ui/routes';
import { SearchLink } from './CourseSearch';
import { Inside } from './LessonBar';
import inside from './inside.module.css';
import phone from './phone.module.css';
import { Frame as PaperFrame } from '../paper/Frame';
import type { ShellProps } from '../types';
import squareMenu from '../_shared/square-menu.module.css';

/**
 * The frame of Paper, with a squarer menu. This home has no coach of its own, so the way to it
 * stays in the bar.
 */
export function Frame(props: ShellProps): JSX.Element {
  const path = usePathname();
  const classes = [squareMenu.frame];
  const inCourse = /^\/courses\/[^/]+(?:\/items\/[^/]+)?\/?$/.test(path);
  if (inCourse) {
    classes.push(phone.frame, inside.frame);
  }
  if (path === LEARNER_HOME || path === MY_COURSES_PATH) {
    classes.push(phone.frame);
  }
  const top = (
    <>
      {props.person === null ? null : <SearchLink />}
      {props.phone}
    </>
  );
  return (
    <PaperFrame {...props} phone={top} homeHasCoach={false} frameClass={classes.join(' ')}>
      <Inside enabled={inCourse}>{props.children}</Inside>
    </PaperFrame>
  );
}
