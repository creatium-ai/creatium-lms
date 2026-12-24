import type { LearnerTheme } from '../types';
import { Analytics, Notice } from './parts';
import { Course } from './Course';
import { Courses } from './Courses';
import { Frame } from './Frame';
import { Home } from './Home';
import { Loading } from './loading/Loading';
import { Panel } from './Panel';
import room from './room.webp';
import { Settings } from './Settings';
import { Upskill } from './Upskill';

/** Dark glass over a quiet room, with the coach next to the skills. */
export const studio: LearnerTheme = {
  id: 'studio',
  name: 'Room',
  picture: room.src,
  ground: 'dark',
  Shell: Frame,
  Panel,
  Home,
  Upskill,
  Courses,
  Course,
  Analytics,
  Settings,
  Notice,
  Loading,
};
