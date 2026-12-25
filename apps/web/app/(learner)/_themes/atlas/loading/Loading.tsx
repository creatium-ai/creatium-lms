'use client';

import type { ComponentType, JSX } from 'react';
import { isKnownEmpty } from '../../known-empty';
import { Loading as PaperLoading } from '../../paper/loading/Loading';
import { LoadingPage } from '../../paper/parts';
import type { LoadingProps, LoadingScreen } from '../../types';
import { AnalyticsLoading } from '../parts';
import { CoursesLoading } from './CoursesLoading';
import { HomeLoading } from './HomeLoading';

const OWN: Readonly<Partial<Record<LoadingScreen, ComponentType>>> = {
  home: HomeLoading,
  courses: CoursesLoading,
  analytics: AnalyticsLoading,
};

/** Three screens have a shape of their own. The others, and a page known to be empty, are Paper's. */
export function Loading(props: LoadingProps): JSX.Element {
  const Screen = isKnownEmpty(props.screen) ? undefined : OWN[props.screen];
  return Screen === undefined ? (
    <PaperLoading {...props} />
  ) : (
    <LoadingPage>
      <Screen />
    </LoadingPage>
  );
}
