'use client';

import type { JSX } from 'react';
import * as C from '../_copy/screen';
import { UNIT_MANAGERS_ID } from '../_state/address';
import { InlineLink } from './panel-styles';
import * as S from './styles';

export const EveryoneNote = (): JSX.Element => (
  <S.Small>
    {C.EVERYONE_NOTE} <InlineLink href={`#${UNIT_MANAGERS_ID}`}>{C.UNITS_TITLE}</InlineLink>{' '}
    {C.EVERYONE_NOTE_END}
  </S.Small>
);
