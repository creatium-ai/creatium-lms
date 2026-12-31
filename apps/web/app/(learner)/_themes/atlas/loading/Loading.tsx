'use client';

import useMediaQuery from '@mui/material/useMediaQuery';
import type { ComponentType, JSX } from 'react';
import { PHONE } from '../CourseSearch';
import { AccountLoading, ProgressLoading } from './PersonalLoading';
import { isKnownEmpty } from '../../known-empty';
import { Loading as PaperLoading } from '../../paper/loading/Loading';
import { LoadingPage } from '../../paper/parts';
import type { LoadingProps, LoadingScreen } from '../../types';
import { AnalyticsLoading } from '../parts';
import { Welcome } from '../Welcome';
import { CoursesLoading } from './CoursesLoading';
import { HomeLoading } from './HomeLoading';

const OWN: Readonly<Partial<Record<LoadingScreen, ComponentType>>> = {
  home: HomeLoading,
  courses: CoursesLoading,
  analytics: AnalyticsLoading,
};

/** Home and Courses share the welcome, including its loading layout. */
export function Loading(props: LoadingProps): JSX.Element {
  const empty = isKnownEmpty(props.screen);
  const phone = useMediaQuery(PHONE);
  if (phone && props.screen === 'settings') {
    return <AccountLoading empty={empty} />;
  }
  if (phone && props.screen === 'analytics') {
    return <ProgressLoading />;
  }
  if (empty && (props.screen === 'home' || props.screen === 'courses')) {
    return (
      <LoadingPage>
        <Welcome loading />
      </LoadingPage>
    );
  }
  const Screen = empty ? undefined : OWN[props.screen];
  return Screen === undefined ? (
    <PaperLoading {...props} />
  ) : (
    <LoadingPage>
      <Screen />
    </LoadingPage>
  );
}
