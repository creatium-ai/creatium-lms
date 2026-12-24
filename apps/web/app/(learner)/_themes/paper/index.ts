import paperPicture from '../../../admin/_ui/maker-ground.webp';
import type { LearnerTheme } from '../types';
import { Analytics, Notice } from './parts';
import { Course } from './Course';
import { Courses } from './Courses';
import { Frame } from './Frame';
import { Home } from './Home';
import { Loading } from './loading/Loading';
import { Panel } from './Panel';
import { Settings } from './Settings';
import { Upskill } from './Upskill';

/** Light glass over the same paper as the admin, with the course and its modules on the home. */
export const paper: LearnerTheme = {
  id: 'paper',
  name: 'Paper',
  picture: paperPicture.src,
  ground: 'light',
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
