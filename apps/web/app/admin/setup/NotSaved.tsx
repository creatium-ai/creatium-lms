'use client';

import { Button, Notice } from '@open-lms/maker-ui';
import { useEffect, useState, type JSX, type RefObject } from 'react';
import { Failure } from '../(shell)/brand/_screen/Outcome';
import { COPY, READY as C } from './copy';
import { allNotSaved } from './not-saved';
import * as R from './ready-styles';
import type { NameDraft } from './useName';
import type { SetupBrand } from './useSetupBrand';

interface NotSavedProps {
  name: NameDraft;
  brand: SetupBrand;
  /** The page's heading: focus goes there when the button it was on is gone. */
  heading: RefObject<HTMLHeadingElement | null>;
}

/** What could not be saved on the way, and one more try. Always there, so it is read out. */
export function NotSaved({ name, brand, heading }: NotSavedProps): JSX.Element {
  const [outcome, setOutcome] = useState<'saved' | 'failed' | null>(null);
  const { lost } = brand;
  const canRetry = name.notSaved || brand.notSaved.length > 0;
  useEffect(() => {
    if (outcome && !canRetry) {
      heading.current?.focus();
    }
  }, [outcome, canRetry, heading]);
  const save = async () => {
    const isSaved = (!name.notSaved || (await name.save())) && (await brand.publish());
    setOutcome(isSaved ? 'saved' : 'failed');
  };
  return (
    <R.NotSaved role="status">
      <RetryNotice name={name} brand={brand} save={save} failed={outcome === 'failed'} />
      {lost.length > 0 ? <Notice tone="warning">{C.lost(lost)}</Notice> : null}
      {outcome === 'saved' ? <Notice>{C.saved}</Notice> : null}
    </R.NotSaved>
  );
}

type RetryProps = Pick<NotSavedProps, 'name' | 'brand'> & { save: () => void; failed: boolean };

function RetryNotice({ name, brand, save, failed }: RetryProps) {
  const notSaved = allNotSaved(name, brand.notSaved);
  const { message } = brand;
  if (!notSaved.length) {
    // A rejected tab icon has been discarded, so there is no longer a retry button.
    return failed && message ? <Notice tone="warning">{message.text}</Notice> : null;
  }
  const unsure = name.unsure || message?.unsure === true;
  const why = name.problem ?? (message && <Failure message={message} />);
  const again = (
    <Button
      size="sm"
      variant="secondary"
      loading={name.busy || brand.busy}
      busyLabel={COPY.saving}
      onClick={save}
    >
      {C.again}
    </Button>
  );
  return (
    <Notice tone="warning" action={again}>
      {C.notSaved(notSaved, unsure)} {failed ? why : null}
    </Notice>
  );
}
