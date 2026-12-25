'use client';

import { CopyButton } from '@open-lms/maker-ui';
import { useState, type JSX, type Ref } from 'react';
import * as S from './Copyable.styles';

export interface CopyableProps {
  /** Left out where the words above it name the value already. */
  label?: string;
  value: string;
  /** What the button that copies the value is called. */
  copy: string;
  /** Said under the value once the browser did not let the page copy. */
  failed?: string;
  copyRef?: Ref<HTMLButtonElement>;
  onCopied?: () => void;
  /** The browser did not let the page copy. */
  onError?: () => void;
}

/** A value to copy elsewhere, shown whole: it wraps where a field would cut it short. */
export function Copyable(props: CopyableProps): JSX.Element {
  const { label, value, copy, failed, copyRef, onCopied, onError } = props;
  const [refused, setRefused] = useState(false);
  return (
    <S.CopyBox>
      {label ? <S.CopyLabel>{label}</S.CopyLabel> : null}
      <S.CopyLine>
        <S.CopyValue>{value}</S.CopyValue>
        <CopyButton
          ref={copyRef}
          variant="secondary"
          text={value}
          label={copy}
          onCopied={() => {
            setRefused(false);
            onCopied?.();
          }}
          onError={() => {
            setRefused(true);
            onError?.();
          }}
        />
      </S.CopyLine>
      {failed && refused ? <S.Failed role="alert">{failed}</S.Failed> : null}
    </S.CopyBox>
  );
}
