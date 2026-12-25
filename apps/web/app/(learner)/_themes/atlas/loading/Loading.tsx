'use client';

import type { JSX } from 'react';
import { isKnownEmpty } from '../../known-empty';
import { Loading as PaperLoading } from '../../paper/loading/Loading';
import { LoadingPage } from '../../paper/parts';
import type { LoadingProps } from '../../types';
import { HomeLoading } from './HomeLoading';

/** The home has a shape of its own. The other screens, and a home without courses, are Paper's. */
export function Loading(props: LoadingProps): JSX.Element {
  if (props.screen !== 'home' || isKnownEmpty('home')) {
    return <PaperLoading {...props} />;
  }
  return (
    <LoadingPage>
      <HomeLoading />
    </LoadingPage>
  );
}
