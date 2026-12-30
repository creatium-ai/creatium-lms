'use client';

import { usePathname } from 'next/navigation';
import type { JSX } from 'react';
import { LEARNER_HOME, MY_COURSES_PATH } from '../../_ui/routes';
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
  if (path === LEARNER_HOME || path === MY_COURSES_PATH) {
    classes.push(phone.frame);
  }
  if (path === MY_COURSES_PATH) {
    classes.push(phone.list);
  }
  return <PaperFrame {...props} homeHasCoach={false} frameClass={classes.join(' ')} />;
}
