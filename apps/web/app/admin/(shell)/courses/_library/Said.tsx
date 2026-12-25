'use client';

import { Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { useBroughtIntoView } from '../../../_ui/BroughtIntoView';
import type { SectionMessage } from '../_course/section-parts';
import * as S from './styles';

/** What came of a change. The card it was made on may be far down, so it is brought into view. */
export function Said({ said }: { said: SectionMessage }): JSX.Element {
  const place = useBroughtIntoView<HTMLDivElement>(said);
  return (
    <S.Said ref={place}>
      <Notice tone={said.ok ? 'info' : 'warning'} role={said.ok ? 'status' : 'alert'}>
        {said.text}
      </Notice>
    </S.Said>
  );
}
