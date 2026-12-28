'use client';

import { Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { COPY_COURSE as C } from '../_copy/copy';
import { StorageText } from '../_deleted/StorageText';
import * as S from './panel-styles';
import { useAnswerInView } from './use-answer-in-view';
import type { Copying } from './useCopyCourse';

/** Makes a draft of the same course. Nothing is asked first: it changes nothing that is there. */
export const CopyCourse = ({ copying }: { copying: Copying }): JSX.Element => (
  <S.CopyButton variant="tertiary" loading={copying.busy} onClick={() => void copying.start()}>
    {C.action}
  </S.CopyButton>
);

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
