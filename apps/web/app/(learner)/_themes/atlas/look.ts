import type { Look } from '../_shared/look';
import { LOOK as PAPER } from '../paper/look';
import own from './analytics.module.css';
import { BoardProgress } from './BoardProgress';
import screen from './screen.module.css';

/** Paper's look, with the progress page in the cards of the home. */
export const LOOK: Look = {
  ...PAPER,
  analytics: { ...PAPER.analytics, ...own, analytics: `${screen.screen} ${own.analytics}` },
  progressTitle: 'Progress',
  CourseFigures: BoardProgress,
};
