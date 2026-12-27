'use client';

import { Button, Notice, Spinner } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX } from 'react';
import { Meter } from '../_upload/Meter';
import * as U from '../_upload/styles';
import { PACKAGE_COPY as C } from './package-copy';
import type { WorkingStage } from './follow';
import * as S from './styles';

const CHECKING = { title: C.checkingTitle, body: C.checkingBody };

const Waiting = ({ text }: { text: string }): JSX.Element => (
  <S.Waiting>
    <Spinner aria-hidden="true" />
    <U.Soft>{text}</U.Soft>
  </S.Waiting>
);

interface WorkingProps {
  stage: WorkingStage;
  onRetry: () => void;
  onCancel: () => void;
  /** What the LMS does once it has the file. */
  checking?: { title: string; body: string };
}
type SendingProps = Omit<WorkingProps, 'stage' | 'checking'> & {
  stage: Extract<WorkingStage, { kind: 'sending' }>;
};

/** How much has gone, and what can be done when nothing moves any more. */
function Sending({ stage, onRetry, onCancel }: SendingProps): JSX.Element {
  const { fileName, sent, secondsLeft, isStalled } = stage;
  return (
    <>
      <Meter name={fileName} sent={sent} secondsLeft={secondsLeft} still={isStalled} />
      {isStalled ? <Notice tone="warning">{C.stalled}</Notice> : <U.Soft>{C.stayHere}</U.Soft>}
      <U.Buttons>
        {isStalled ? <Button onClick={onRetry}>{C.retry}</Button> : null}
        <Button variant="secondary" onClick={onCancel}>
          {C.cancel}
        </Button>
      </U.Buttons>
    </>
  );
}

/** The file on its way: looked into, sent, then checked by the LMS. */
export function Working(props: WorkingProps): JSX.Element {
  const { stage, onRetry, onCancel, checking = CHECKING } = props;
  const isStalled = stage.kind === 'sending' && stage.isStalled;
  const name = useRef<HTMLParagraphElement>(null);
  // The button that had focus is gone: first the file picker's, and later Try again or Cancel.
  useEffect(() => {
    if (document.activeElement === document.body) {
      name.current?.focus();
    }
  }, [stage.kind, isStalled]);
  return (
    <U.Body>
      {stage.kind === 'checking' ? <U.Title>{checking.title}</U.Title> : null}
      <S.WorkingName ref={name} tabIndex={-1}>
        {stage.fileName}
      </S.WorkingName>
      {stage.kind === 'looking' ? <Waiting text={C.looking} /> : null}
      {stage.kind === 'saving' ? <Waiting text={C.saving} /> : null}
      {stage.kind === 'checking' ? <Waiting text={checking.body} /> : null}
      {stage.kind === 'sending' ? (
        <Sending stage={stage} onRetry={onRetry} onCancel={onCancel} />
      ) : null}
    </U.Body>
  );
}
