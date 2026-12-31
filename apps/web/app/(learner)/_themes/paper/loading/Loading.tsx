'use client';

import type { ComponentType, JSX } from 'react';
import { isKnownEmpty } from '../../known-empty';
import type { LoadingProps, LoadingScreen } from '../../types';
import { AnalyticsLoading, LoadingPage, NoticeLoading, NotificationsLoading } from '../parts';
import { CourseLoading } from './CourseLoading';
import { CoursesLoading } from './CoursesLoading';
import { HomeLoading } from './HomeLoading';
import { ItemLoading } from './ItemLoading';
import { NoCoursesLoading } from './NoCoursesLoading';
import { NoAppsLoading, SettingsLoading } from './SettingsLoading';
import { UpskillLoading } from './UpskillLoading';

type Shape = ComponentType<Omit<LoadingProps, 'screen'>>;

const SCREENS: Readonly<Record<LoadingScreen, Shape>> = {
  home: HomeLoading,
  courses: CoursesLoading,
  course: CourseLoading,
  item: ItemLoading,
  upskill: UpskillLoading,
  analytics: AnalyticsLoading,
  settings: SettingsLoading,
  notifications: NotificationsLoading,
  notice: NoticeLoading,
};

/** A page known to be empty has a shape of its own. */
const EMPTY: Readonly<Partial<Record<LoadingScreen, Shape>>> = {
  home: NoCoursesLoading,
  courses: NoCoursesLoading,
  settings: NoAppsLoading,
};

const shapeOf = (screen: LoadingScreen): Shape =>
  isKnownEmpty(screen) ? (EMPTY[screen] ?? NoticeLoading) : SCREENS[screen];

export function Loading({ screen, ...rest }: LoadingProps): JSX.Element {
  const Screen = shapeOf(screen);
  return (
    <LoadingPage>
      <Screen {...rest} />
    </LoadingPage>
  );
}
