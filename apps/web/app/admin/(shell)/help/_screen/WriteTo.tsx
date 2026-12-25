'use client';

import { TextField } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { TouchCopyButton } from '../../../_ui/TouchButton';
import * as S from './styles';

/** The help address, for a person who has to write the email themselves. */
export function WriteTo({ address }: { address: string }): JSX.Element {
  return (
    <S.Address>
      <TextField label="Write to" value={address} readOnly />
      <TouchCopyButton variant="primary" text={address} label="Copy" />
    </S.Address>
  );
}
