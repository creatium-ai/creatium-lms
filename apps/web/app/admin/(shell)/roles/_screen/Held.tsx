'use client';

import { CheckIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { VisuallyHidden } from '../../../_ui/parts';
import { NO, READ, YES, type Level } from '../_copy/matrix';
import * as S from './styles';
import { Tag } from './Tag';

/** A tick, "Read", or a dash. */
export function Held({ level }: { level: Level }): JSX.Element {
  if (level === 'read') {
    return <Tag>{READ}</Tag>;
  }
  if (level === 'all') {
    return (
      <S.Mark>
        <CheckIcon size={14} />
        <VisuallyHidden>{YES}</VisuallyHidden>
      </S.Mark>
    );
  }
  return (
    <S.NoMark>
      <span aria-hidden="true">-</span>
      <VisuallyHidden>{NO}</VisuallyHidden>
    </S.NoMark>
  );
}
