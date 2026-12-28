'use client';

import { Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { StorageText } from '../_deleted/StorageText';
import { useAnswerInView } from './use-answer-in-view';
import type { Copying } from './useCopyCourse';

/** Why there is no copy, under the button that was pressed. */
export function CopyMessage({ refused }: Pick<Copying, 'refused'>): JSX.Element | null {
  const place = useAnswerInView(refused);
  return refused === null ? null : (
    <div role="alert" ref={place}>
      <Notice tone="warning">
        <StorageText>{refused}</StorageText>
      </Notice>
    </div>
  );
}
