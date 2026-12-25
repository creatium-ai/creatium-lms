import { paper } from '../paper';
import type { LearnerTheme } from '../types';
import { Frame } from './Frame';
import { Home } from './Home';
import { Loading } from './loading/Loading';

/** The paper with its fine map lines, and a home that shows where every course stands. */
export const atlas: LearnerTheme = {
  ...paper,
  id: 'atlas',
  name: 'Atlas',
  showsTotals: true,
  opensOnSoonest: true,
  Shell: Frame,
  Home,
  Loading,
};
