'use client';

import { Button, CopyButton, Dialog } from '@open-lms/maker-ui';
import { useSyncExternalStore, type JSX } from 'react';
import { useCloseWarning } from '../../_ui/useCloseWarning';
import { NOTES_COPY as C, statusText } from './copy';
import { leftNotes, NOTHING_LEFT } from './left-notes';
import * as S from './styles';

/** Shows a note that could not be saved once its field is gone, so that no words are lost unseen. */
export function UnsavedNote(): JSX.Element | null {
  const { refused, atRisk } = useSyncExternalStore(
    leftNotes.subscribe,
    leftNotes.view,
    () => NOTHING_LEFT,
  );
  useCloseWarning(atRisk);
  if (refused === null) {
    return null;
  }
  const { text } = refused.draft;
  const close = () => leftNotes.close();
  return (
    <Dialog
      open
      onClose={close}
      title={C.unsaved}
      description={statusText(refused.status)}
      actions={
        <>
          <Button variant="secondary" onClick={close}>
            {C.close}
          </Button>
          <CopyButton variant="primary" text={text} label={C.copy} />
        </>
      }
    >
      {/* A long note scrolls, also without a mouse. */}
      <S.Words role="group" aria-label={C.field} tabIndex={0}>
        {text}
      </S.Words>
    </Dialog>
  );
}
