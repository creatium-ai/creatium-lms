'use client';

import type { JSX, RefObject } from 'react';
import { NEW_COPY as C } from './new-copy';
import * as S from './new-styles';

export interface ContentHeadProps {
  title: string;
  at?: RefObject<HTMLHeadingElement | null>;
}

/** Which course the modules under it are of. */
export const ContentHead = ({ title, at }: ContentHeadProps): JSX.Element => (
  <S.Head>
    <S.Title ref={at} tabIndex={-1}>
      {title.trim() || C.untitled}
    </S.Title>
    <S.DragLead>{C.contentLead}</S.DragLead>
  </S.Head>
);
