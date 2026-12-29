'use client';

import { ConfirmDialog } from '@open-lms/maker-ui';
import { useEffect, useRef, useState, type JSX } from 'react';
import { VisuallyHidden } from '../../../_ui/parts';
import { WorthKnowing } from '../_package/Added';
import { Choosing, Refused, saidOf } from '../_package/Choosing';
import {
  aboutPackage,
  lessonsPlace,
  lessonsTitle,
  PACKAGE_COPY as P,
} from '../_package/package-copy';
import type { Stage } from '../_package/run';
import type { PackageUpload } from '../_package/usePackageUpload';
import { Working } from '../_package/Working';
import { useCloseWarning, useHeldBack, useScreenOn } from '../_upload/browser';
import * as U from '../_upload/styles';
import * as S from './package-part-styles';

type DoneProps = Pick<Extract<Stage, { kind: 'done' }>, 'added' | 'lessons'>;

function Done({ added, lessons }: DoneProps): JSX.Element {
  const title = useRef<HTMLHeadingElement>(null);
  // The button that had focus is gone.
  useEffect(() => title.current?.focus(), []);
  return (
    <>
      <U.Title ref={title} tabIndex={-1}>
        {lessons ? lessonsTitle(lessons) : P.doneTitle}
      </U.Title>
      {lessons ? <U.Soft>{lessonsPlace(lessons)}</U.Soft> : <U.FileName>{added.title}</U.FileName>}
      <U.Soft>{aboutPackage(added)}</U.Soft>
      <WorthKnowing codes={added.warnings} />
    </>
  );
}

export interface PackagePartProps {
  upload: PackageUpload;
  /** What to choose, and what becomes of what is there. */
  lead?: string;
  note?: string | null;
  /** What the file can be, when that is not a package with one lesson. */
  hint?: string;
}

/** Choosing a package, sending it and what came of that, inside a dialog. */
export function PackagePart({ upload, lead, note, hint }: PackagePartProps): JSX.Element {
  const { stage, refused, said, choose, forget, retry, cancel } = upload;
  const isWorking = stage.kind !== 'choosing' && stage.kind !== 'done';
  return (
    <S.PackageArea>
      {refused ? <Refused {...refused} /> : null}
      {stage.kind === 'choosing' ? (
        <>
          {lead ? <U.Soft>{note ? `${lead} ${note}` : lead}</U.Soft> : null}
          <S.Plain>
            <Choosing onChoose={choose} onWrong={forget} hint={hint} takeFocus={said !== ''} />
          </S.Plain>
        </>
      ) : null}
      {isWorking ? (
        <S.Plain>
          <Working stage={stage} onRetry={retry} onCancel={cancel} />
        </S.Plain>
      ) : null}
      {stage.kind === 'done' ? <Done {...stage} /> : null}
      <VisuallyHidden role="status">{saidOf(stage, said)}</VisuallyHidden>
    </S.PackageArea>
  );
}

/** Closing a dialog while its package is on the way: asked first, as that ends the sending. */
export function useClosing(upload: PackageUpload, onClose: () => void) {
  const { stage, cancel } = upload;
  const [isAsking, setAsking] = useState(false);
  const during = stage.kind === 'sending' || stage.kind === 'checking' ? stage.kind : null;
  const isSending = during !== null;
  useScreenOn(isSending);
  useCloseWarning(isSending);
  useHeldBack(isSending, () => setAsking(true));
  const question = (
    <ConfirmDialog
      open={isAsking && isSending}
      {...P.closing[during ?? 'sending']}
      confirmLabel={P.close}
      cancelLabel={P.stay}
      onClose={() => setAsking(false)}
      onConfirm={() => {
        cancel();
        onClose();
      }}
    />
  );
  return {
    question,
    /** Nothing is on its way, so the dialog has its buttons. */
    isIdle: stage.kind === 'choosing' || stage.kind === 'done',
    /** That has to end first. */
    isSaving: stage.kind === 'saving',
    close: () => (isSending ? setAsking(true) : onClose()),
  };
}
