'use client';

import type { JSX } from 'react';
import { Frame as PaperFrame } from '../paper/Frame';
import type { ShellProps } from '../types';

/** The frame of Paper. This home has no coach of its own, so the way to it stays in the bar. */
export const Frame = (props: ShellProps): JSX.Element => (
  <PaperFrame {...props} homeHasCoach={false} />
);
