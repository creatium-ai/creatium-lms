'use client';

import { CopyButton } from '@open-lms/maker-ui';
import type { JSX, Ref } from 'react';
import * as S from './Copyable.styles';

export interface CopyableProps {
  label: string;
  value: string;
  /** What the button that copies the value is called. */
  copy: string;
  copyRef?: Ref<HTMLButtonElement>;
  onCopied?: () => void;
  /** The browser did not let the page copy. */
  onError?: () => void;
}

/** A value to copy elsewhere, shown whole: it wraps where a field would cut it short. */
export function Copyable({ label, value, copy, copyRef, ...events }: CopyableProps): JSX.Element {
  return (
    <S.CopyBox>
      <S.CopyLabel>{label}</S.CopyLabel>
      <S.CopyLine>
        <S.CopyValue>{value}</S.CopyValue>
        <CopyButton ref={copyRef} variant="secondary" text={value} label={copy} {...events} />
      </S.CopyLine>
    </S.CopyBox>
  );
}
