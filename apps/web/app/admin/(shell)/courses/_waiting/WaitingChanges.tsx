'use client';

import type { WaitingChange } from '@open-lms/contracts';
import { Button, Notice } from '@open-lms/maker-ui';
import { useId, useRef, useState, type JSX } from 'react';
import { AdminIcon } from '../../../_ui/AdminIcon';
import { ChangeDialog } from './ChangeDialog';
import type { WaitingView } from './load';
import { useDecide } from './useDecide';
import { askedBy, WAITING_COPY as C, waitingTitle, wantsOf } from './waiting-copy';
import * as S from './waiting-styles';

interface RowProps {
  change: WaitingChange;
  onSee: () => void;
}

function Row({ change, onSee }: RowProps): JSX.Element {
  const id = useId();
  return (
    <li>
      <S.Words>
        <span id={id}>{wantsOf(change)}</span>
        <small>{askedBy(change)}</small>
      </S.Words>
      <Button variant="secondary" size="sm" aria-describedby={id} onClick={onSee}>
        {C.see}
      </Button>
    </li>
  );
}

interface AskedProps {
  changes: readonly WaitingChange[];
  onSee: (change: WaitingChange) => void;
}

function Asked({ changes, onSee }: AskedProps): JSX.Element {
  const id = useId();
  return (
    <S.Card aria-labelledby={id}>
      <AdminIcon name="sparkle" size={20} />
      <div>
        <h2 id={id}>{waitingTitle(changes.length)}</h2>
        <p>{C.lead}</p>
        <ul>
          {changes.map((change) => (
            <Row key={change.id} change={change} onSee={() => onSee(change)} />
          ))}
        </ul>
      </div>
    </S.Card>
  );
}

export interface WaitingChangesProps {
  courseId: string;
  waiting: WaitingView;
}

/**
 * What assistants asked for in this published course. Each is applied or discarded where old and new
 * are seen, never from here.
 */
export function WaitingChanges({ courseId, waiting }: WaitingChangesProps): JSX.Element {
  const [open, setOpen] = useState<WaitingChange | null>(null);
  const said = useRef<HTMLDivElement>(null);
  // Null: to the button that opened the dialog. Once decided, that button goes with its change.
  const back = useRef<HTMLElement | null>(null);
  const deciding = useDecide(courseId, () => {
    back.current = said.current;
    setOpen(null);
  });
  const changes = waiting === 'unread' ? [] : waiting;
  const see = (change: WaitingChange) => {
    back.current = null;
    deciding.begin();
    setOpen(change);
  };
  return (
    <S.Waiting>
      <div role="status" ref={said} tabIndex={-1}>
        {deciding.done ? <Notice tone="info">{deciding.done}</Notice> : null}
        {waiting === 'unread' ? <Notice tone="warning">{C.unread}</Notice> : null}
      </div>
      {changes.length > 0 ? <Asked changes={changes} onSee={see} /> : null}
      {open ? (
        <ChangeDialog
          change={open}
          deciding={deciding}
          returnFocus={back}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </S.Waiting>
  );
}
