'use client';

import { Button, Dialog } from '@open-lms/maker-ui';
import type { JSX, ReactNode } from 'react';
import * as S from '../../courses/_enrol/styles';
import type { Chosen } from './choice';
import { CHOOSE_COPY as C, sendingText } from './copy';
import { retryIds, type Words } from './results';
import { SendResult } from './SendResult';
import type { Sending } from './useSend';

export interface BulkDialogProps {
  title: string;
  chosen: Chosen;
  sending: Sending;
  words: Words;
  place: string;
  /** The word on the button that sends, and on the line that counts while it does. */
  send: string;
  running: string;
  /** Whether what is needed has been picked. */
  ready: boolean;
  onSend: () => void;
  /** `allDone`: nobody was left out, so the choice has served. */
  onClose: (allDone: boolean) => void;
  /** What has to be picked before sending. */
  children: ReactNode;
}

/** Whether everyone was seen to, so the choice has served, however the window is closed. */
export const served = ({ step }: Sending): boolean =>
  step.kind === 'finished' &&
  step.answers.every(({ kind }) => kind === 'done' || kind === 'already');

export type SendingActionsProps = Pick<
  BulkDialogProps,
  'sending' | 'ready' | 'send' | 'onSend' | 'onClose'
>;

export function SendingActions(props: SendingActionsProps): JSX.Element {
  const { sending, ready, send, onSend, onClose } = props;
  const { step } = sending;
  if (step.kind === 'finished') {
    return (
      <>
        {retryIds(step.answers).length === 0 ? null : (
          <Button variant="secondary" onClick={() => void sending.retry(step.answers)}>
            {C.retry}
          </Button>
        )}
        <Button onClick={() => onClose(served(sending))}>{C.done}</Button>
      </>
    );
  }
  const running = step.kind === 'running';
  return (
    <>
      <Button variant="secondary" disabled={running} onClick={() => onClose(false)}>
        {C.cancel}
      </Button>
      <Button loading={running} disabled={!ready} onClick={onSend}>
        {send}
      </Button>
    </>
  );
}

type SendingBodyProps = Pick<BulkDialogProps, 'sending' | 'words' | 'place' | 'chosen' | 'running'>;

/** How far it is, and then what came of it. */
export function SendingBody(props: SendingBodyProps & { children?: ReactNode }): JSX.Element {
  const { sending, words, place, chosen, running, children } = props;
  const { step } = sending;
  if (step.kind === 'finished') {
    return <SendResult answers={step.answers} words={words} place={place} chosen={chosen} />;
  }
  return step.kind === 'running' ? (
    <S.Text role="status">{sendingText(running, step.done, step.total)}</S.Text>
  ) : (
    <S.Stack>{children}</S.Stack>
  );
}

/** Picking what the chosen people get, sending it, and what came of it. */
export function BulkDialog(props: BulkDialogProps): JSX.Element {
  const { title, sending, onClose } = props;
  return (
    <Dialog
      open
      title={title}
      busy={sending.step.kind === 'running'}
      onClose={() => onClose(served(sending))}
      actions={<SendingActions {...props} />}
    >
      <SendingBody {...props} />
    </Dialog>
  );
}
