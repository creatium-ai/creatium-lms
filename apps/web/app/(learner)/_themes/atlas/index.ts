import { paper } from '../paper';
import type { LearnerTheme } from '../types';
import { Course } from './Course';
import { Courses } from './Courses';
import { Frame } from './Frame';
import { Home } from './Home';
import { Loading } from './loading/Loading';
import { Analytics } from './parts';
import { Settings } from './Settings';

/** The paper with its fine map lines, and pages that show where every course stands. */
export const atlas: LearnerTheme = {
  ...paper,
  id: 'atlas',
  name: 'Atlas',
  showsTotals: true,
  opensOnSoonest: true,
  Shell: Frame,
  Home,
  Courses,
  Course,
  Analytics,
  Settings,
  Loading,
};
