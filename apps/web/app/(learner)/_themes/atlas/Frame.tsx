'use client';

import type { JSX } from 'react';
import { Frame as PaperFrame } from '../paper/Frame';
import type { ShellProps } from '../types';
import squareMenu from '../_shared/square-menu.module.css';

/**
 * The frame of Paper, with a squarer menu. This home has no coach of its own, so the way to it
 * stays in the bar.
 */
export const Frame = (props: ShellProps): JSX.Element => (
  <PaperFrame {...props} homeHasCoach={false} frameClass={squareMenu.frame} />
);
