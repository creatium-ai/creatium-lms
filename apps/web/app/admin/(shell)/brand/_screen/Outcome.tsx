'use client';

import { Button, Notice } from '@open-lms/maker-ui';
import type { JSX, RefObject } from 'react';
import type { PictureKind } from '../../../../_api/brand';
import { reloadPage } from '../../../../_lms/leave';
import { BroughtIntoView } from '../../../_ui/BroughtIntoView';
import { COMPANY_STATES } from '../../../_ui/state-copy';

export type Message = {
  tone: 'done' | 'failed';
  text: string;
  picture?: PictureKind;
  reload?: boolean;
  /** No answer came, so it may be saved. */
  unsure?: boolean;
} | null;

/** Why it was not saved, with a button where only reading the page again helps. */
export function Failure({ message }: { message: NonNullable<Message> }): JSX.Element {
  return (
    <>
      {message.text}
      {message.reload ? (
        <div style={{ marginTop: 12 }}>
          <Button type="button" variant="secondary" size="sm" onClick={reloadPage}>
            {COMPANY_STATES.company_changed.reload}
          </Button>
        </div>
      ) : null}
    </>
  );
}

interface OutcomeProps {
  message: Message;
  /** For the focus, where a change takes away the button that had it. */
  place?: RefObject<HTMLDivElement | null>;
}

/**
 * Always in the page, so what comes of saving is read out. It stands at the top and Save can be at
 * the foot, so it is brought into view: pass the same `message` for as long as nothing new is said.
 */
export function Outcome({ message, place }: OutcomeProps): JSX.Element {
  const show = (tone: 'done' | 'failed') => (message?.tone === tone ? message : null);
  const [done, failed] = [show('done'), show('failed')];
  return (
    <div ref={place} tabIndex={place && -1}>
      <div role="status">
        {done ? (
          <BroughtIntoView message={done}>
            <Notice tone="info">{done.text}</Notice>
          </BroughtIntoView>
        ) : null}
      </div>
      <div role="alert">
        {failed ? (
          <BroughtIntoView message={failed}>
            <Notice tone="warning">
              <Failure message={failed} />
            </Notice>
          </BroughtIntoView>
        ) : null}
      </div>
    </div>
  );
}
