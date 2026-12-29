'use client';

import type { WaitingChange } from '@open-lms/contracts';
import { Button, Dialog, Notice } from '@open-lms/maker-ui';
import type { JSX, RefObject } from 'react';
import { Comparison } from './Comparison';
import type { Deciding } from './useDecide';
import { askedBy, WAITING_COPY as C, wantsOf } from './waiting-copy';
import * as S from './waiting-styles';

export interface ChangeDialogProps {
  change: WaitingChange;
  deciding: Pick<Deciding, 'busy' | 'refused' | 'decide'>;
  returnFocus: RefObject<HTMLElement | null>;
  onClose: () => void;
}

/** Applying what is not shown is not offered. */
function Answers({ change, deciding }: Pick<ChangeDialogProps, 'change' | 'deciding'>) {
  const { busy, decide } = deciding;
  const { id, shown } = change;
  return (
    <>
      <Button
        variant="secondary"
        loading={busy === 'discard'}
        disabled={busy === 'apply'}
        onClick={() => void decide(id, 'discard')}
      >
        {C.discard}
      </Button>
      {shown ? (
        <Button
          loading={busy === 'apply'}
          disabled={busy === 'discard'}
          onClick={() => void decide(id, 'apply')}
        >
          {C.apply}
        </Button>
      ) : null}
    </>
  );
}

/** Old and new of one change, and the only place where it is decided on. */
export function ChangeDialog(props: ChangeDialogProps): JSX.Element {
  const { change, deciding, returnFocus, onClose } = props;
  const { busy, refused } = deciding;
  const { shown } = change;
  return (
    <Dialog
      open
      {...{ onClose, returnFocus }}
      busy={busy !== null}
      size="xl"
      dividers
      title={wantsOf(change)}
      description={shown ? `${askedBy(change)}. ${C.lead}` : `${askedBy(change)}.`}
      actions={<Answers change={change} deciding={deciding} />}
    >
      <S.Body>
        <div role="alert">{refused ? <Notice tone="warning">{refused}</Notice> : null}</div>
        {shown ? <Comparison shown={shown} /> : <Notice tone="warning">{C.stale}</Notice>}
      </S.Body>
    </Dialog>
  );
}
