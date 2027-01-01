'use client';

import { useEffect, useRef, type JSX } from 'react';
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
import * as U from '../_upload/styles';
import { useClosing } from '../_upload/useClosing';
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
  /** No file can be chosen just now. */
  disabled?: boolean;
}

/** Choosing a package, sending it and what came of that, inside a dialog. */
export function PackagePart(props: PackagePartProps): JSX.Element {
  const { upload, lead, note, hint, disabled } = props;
  const { stage, refused, said, choose, forget, retry, cancel } = upload;
  const isWorking = stage.kind !== 'choosing' && stage.kind !== 'done';
  return (
    <S.PackageArea>
      {refused ? <Refused {...refused} /> : null}
      {stage.kind === 'choosing' && !refused?.requiresReview ? (
        <>
          {lead ? <U.Soft>{note ? `${lead} ${note}` : lead}</U.Soft> : null}
          <S.Plain>
            <Choosing
              {...{ hint, disabled }}
              onChoose={choose}
              onWrong={forget}
              takeFocus={said !== ''}
            />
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

/** Closing the dialog of a package. */
export function usePackageClosing({ stage, cancel }: PackageUpload, onClose: () => void) {
  const during = stage.kind === 'checking' ? stage.kind : 'sending';
  const isSending = stage.kind === during;
  return {
    ...useClosing({ isSending, words: P.closing[during], cancel, onClose }),
    /** Nothing is on its way, so the dialog has its buttons. */
    isIdle: stage.kind === 'choosing' || stage.kind === 'done',
    /** That has to end first. */
    isSaving: stage.kind === 'saving',
  };
}
