'use client';

import type { ComponentType, JSX } from 'react';
import { isKnownEmpty } from '../../known-empty';
import type { LoadingProps, LoadingScreen } from '../../types';
import { AnalyticsLoading, LoadingPage, NoticeLoading } from '../parts';
import { CourseLoading } from './CourseLoading';
import { CoursesLoading } from './CoursesLoading';
import { HomeLoading } from './HomeLoading';
import { ItemLoading } from './ItemLoading';
import { NoCoursesLoading } from './NoCoursesLoading';
import { SettingsLoading } from './SettingsLoading';
import { UpskillLoading } from './UpskillLoading';

const SCREENS: Readonly<Record<LoadingScreen, ComponentType<Omit<LoadingProps, 'screen'>>>> = {
  home: HomeLoading,
  courses: CoursesLoading,
  course: CourseLoading,
  item: ItemLoading,
  upskill: UpskillLoading,
  analytics: AnalyticsLoading,
  settings: SettingsLoading,
  notice: NoticeLoading,
};

/** A page known to be empty has a shape of its own. */
function shapeOf(screen: LoadingScreen): (typeof SCREENS)[LoadingScreen] {
  if (!isKnownEmpty(screen)) {
    return SCREENS[screen];
  }
  return screen === 'home' || screen === 'courses' ? NoCoursesLoading : NoticeLoading;
}

export function Loading({ screen, ...rest }: LoadingProps): JSX.Element {
  const Screen = shapeOf(screen);
  return (
    <LoadingPage>
      <Screen {...rest} />
    </LoadingPage>
  );
}
