'use client';

import type { ComponentType, JSX } from 'react';
import { isKnownEmpty } from '../../known-empty';
import { useHasOpenCoach } from '../../_shared/CoachTalk';
import type { LoadingProps, LoadingScreen } from '../../types';
import { AnalyticsLoading, LoadingPage, NoticeLoading, NotificationsLoading } from '../parts';
import { CourseLoading } from './CourseLoading';
import { CoursesLoading } from './CoursesLoading';
import { HomeLoading } from './HomeLoading';
import { ItemLoading } from './ItemLoading';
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
  notifications: NotificationsLoading,
  notice: NoticeLoading,
};

/** A page known to be empty is only a small card. With a coach the home is more than that. */
const shapeOf = ({ screen, hasCoach }: LoadingProps): LoadingScreen =>
  isKnownEmpty(screen) && !(screen === 'home' && hasCoach) ? 'notice' : screen;

/** The home leaves out a coach that is not connected, so its place is not drawn here either. */
export function Loading({ screen, hasCoach: mayHaveCoach = false }: LoadingProps): JSX.Element {
  const isOpen = useHasOpenCoach();
  const hasCoach = mayHaveCoach && isOpen;
  const Screen = SCREENS[shapeOf({ screen, hasCoach })];
  return (
    <LoadingPage>
      <Screen hasCoach={hasCoach} />
    </LoadingPage>
  );
}
