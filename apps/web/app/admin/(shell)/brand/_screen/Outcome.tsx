'use client';

import { Button, Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { reloadPage } from '../../../../_lms/leave';
import { COMPANY_STATES } from '../../../_ui/state-copy';

export type Message = { tone: 'done' | 'failed'; text: string; reload?: boolean } | null;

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

/** Always in the page, so what comes of saving is read out. */
export function Outcome({ message }: { message: Message }): JSX.Element {
  const show = (tone: 'done' | 'failed') => (message?.tone === tone ? message : null);
  const [done, failed] = [show('done'), show('failed')];
  return (
    <div>
      <div role="status">{done ? <Notice tone="info">{done.text}</Notice> : null}</div>
      <div role="alert">
        {failed ? (
          <Notice tone="warning">
            <Failure message={failed} />
          </Notice>
        ) : null}
      </div>
    </div>
  );
}
