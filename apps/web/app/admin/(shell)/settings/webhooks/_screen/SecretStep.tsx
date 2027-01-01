'use client';

import { Notice } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX } from 'react';
import { Copyable } from '../../../../../_ui/Copyable';
import * as Parts from '../../sign-in/_screen/styles';
import * as C from '../_copy';

/** The secret, shown this once. The way to copy it takes the focus. */
export function SecretStep({ secret }: { secret: string }): JSX.Element {
  const copy = useRef<HTMLButtonElement>(null);
  useEffect(() => copy.current?.focus(), []);
  return (
    <Parts.Stack>
      <Notice tone="warning" role="alert">
        {C.SECRET.warning} {C.SECRET.hint}
      </Notice>
      <Copyable label={C.SECRET.label} value={secret} copy={C.SECRET.copy} copyRef={copy} />
    </Parts.Stack>
  );
}
