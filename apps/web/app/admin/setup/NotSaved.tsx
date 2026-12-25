'use client';

import { Button, Notice } from '@open-lms/maker-ui';
import { useState, type JSX, type RefObject } from 'react';
import { Failure } from '../(shell)/brand/_screen/Outcome';
import { COPY, READY as C } from './copy';
import * as R from './ready-styles';
import type { SetupBrand } from './useSetupBrand';

interface NotSavedProps {
  brand: SetupBrand;
  /** The page's heading: focus goes there when the button it was on is gone. */
  heading: RefObject<HTMLHeadingElement | null>;
}

/** What could not be saved on the brand step, and one more try. Always there, so it is read out. */
export function NotSaved({ brand, heading }: NotSavedProps): JSX.Element {
  const [outcome, setOutcome] = useState<'saved' | 'failed' | null>(null);
  const { notSaved, lost, message, busy } = brand;
  const save = async () => {
    const isSaved = await brand.publish();
    setOutcome(isSaved ? 'saved' : 'failed');
    if (isSaved) {
      heading.current?.focus();
    }
  };
  const again = (
    <Button size="sm" variant="secondary" loading={busy} busyLabel={COPY.saving} onClick={save}>
      {C.again}
    </Button>
  );
  return (
    <R.NotSaved role="status">
      {notSaved.length > 0 ? (
        <Notice tone="warning" action={again}>
          {C.notSaved(notSaved)}{' '}
          {outcome === 'failed' && message ? <Failure message={message} /> : null}
        </Notice>
      ) : null}
      {lost.length > 0 ? <Notice tone="warning">{C.lost(lost)}</Notice> : null}
      {outcome === 'saved' ? <Notice>{C.saved}</Notice> : null}
    </R.NotSaved>
  );
}
