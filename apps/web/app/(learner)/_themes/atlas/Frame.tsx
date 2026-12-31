'use client';

import useMediaQuery from '@mui/material/useMediaQuery';
import { usePathname } from 'next/navigation';
import { createContext, type JSX } from 'react';
import { LEARNER_HOME, MY_COURSES_PATH, SETTINGS_PATH } from '../../_ui/routes';
import { useKeptCourse } from '../../_courses/use-kept-course';
import { PHONE, SearchLink } from './CourseSearch';
import { Back, Inside } from './LessonBar';
import page from './personal.module.css';
import inside from './inside.module.css';
import phone from './phone.module.css';
import { Frame as PaperFrame } from '../paper/Frame';
import type { ShellProps } from '../types';
import squareMenu from '../_shared/square-menu.module.css';

export const SignOutPath = createContext<string | null>(null);

function frameClass(path: string, inCourse: boolean): string {
  const classes = [squareMenu.frame];
  if (inCourse || path === SETTINGS_PATH) {
    classes.push(phone.frame, inside.frame);
  }
  if (path === SETTINGS_PATH) {
    classes.push(page.plain);
  }
  if (path === '/analytics') {
    classes.push(phone.frame, page.plain, page.progress);
  }
  if (path === LEARNER_HOME || path === MY_COURSES_PATH) {
    classes.push(phone.frame);
  }
  return classes.join(' ');
}

export function Frame(props: ShellProps): JSX.Element {
  const path = usePathname();
  const isPhone = useMediaQuery(PHONE);
  const home = useKeptCourse()(LEARNER_HOME);
  const inCourse = /^\/courses\/[^/]+(?:\/items\/[^/]+)?\/?$/.test(path);
  const top = (
    <>
      {props.person === null ? null : <SearchLink />}
      {props.phone}
    </>
  );
  return (
    <PaperFrame {...props} phone={top} homeHasCoach={false} frameClass={frameClass(path, inCourse)}>
      <SignOutPath value={props.signOutPath}>
        {isPhone && path === SETTINGS_PATH && <Back href={home} title="Home" />}
        <Inside enabled={inCourse}>{props.children}</Inside>
      </SignOutPath>
    </PaperFrame>
  );
}
