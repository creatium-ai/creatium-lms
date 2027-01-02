'use client';

import { FileDrop, Notice } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX, type ReactNode } from 'react';
import { StorageText } from '../_deleted/StorageText';
import { tenthsText } from '../_upload/amounts';
import { PACKAGE_COPY as C } from './package-copy';
import type { UploadState } from './follow';
import * as S from './styles';

const ACCEPT = '.zip,.h5p,application/zip,application/x-zip-compressed';

export type RefusedProps = NonNullable<UploadState<never>['refused']> & {
  /** What can be done about it right here. */
  action?: ReactNode;
};

/** Why the last file was not added. Focus comes here, since what had it is gone. */
export function Refused({
  fileName,
  reasons,
  title: words = C.refused(fileName),
  action,
}: RefusedProps): JSX.Element {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  return (
    <Notice tone="warning">
      <S.RefusedTitle ref={title} tabIndex={-1}>
        {words}
      </S.RefusedTitle>
      {reasons.length === 1 ? (
        <S.Reason>
          <StorageText>{reasons[0] ?? ''}</StorageText>
        </S.Reason>
      ) : (
        <S.Reasons>
          {reasons.map((reason) => (
            <li key={reason}>
              <StorageText>{reason}</StorageText>
            </li>
          ))}
        </S.Reasons>
      )}
      {action}
    </Notice>
  );
}

interface ChoosingProps {
  onChoose: (file: File) => void;
  /** A file of another kind was chosen, which is said here. */
  onWrong: () => void;
  label?: string;
  hint?: string;
  /** What the drop area asks for, when it is not any zip. */
  drop?: string;
  /** The names and types to choose from, when it is not any zip. */
  accept?: string;
  /** For a file of another kind. */
  notZip?: (fileName: string) => string;
  /** The button that had focus went with the upload that was cancelled. */
  takeFocus: boolean;
  /** Something else is on its way in here first. */
  disabled?: boolean;
}

/** Where a zip is dropped or chosen. */
export function Choosing(props: ChoosingProps): JSX.Element {
  const { onChoose, onWrong, label = C.file, hint = C.hint, notZip = C.notZip, takeFocus } = props;
  const area = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (takeFocus) {
      area.current?.focus();
    }
  }, [takeFocus]);
  return (
    <S.Area ref={area} tabIndex={-1}>
      <FileDrop
        label={label}
        hint={hint}
        dropText={props.drop ?? C.drop}
        buttonLabel={C.choose}
        accept={props.accept ?? ACCEPT}
        messages={{ type: (file) => notZip(file.name) }}
        value={null}
        disabled={props.disabled}
        onChange={(file) => (file ? onChoose(file) : undefined)}
        onReject={onWrong}
      />
    </S.Area>
  );
}

/** What a screen reader hears: each tenth of the way, and every change of state. Not each percent. */
export function saidOf(
  stage: UploadState<{ kind: 'done' | 'uncertain' | 'ready' }>['stage'],
  said: string,
  checking: string = C.checkingTitle,
): string {
  switch (stage.kind) {
    case 'looking':
      return C.looking;
    case 'saving':
      return C.saving;
    case 'sending':
      return stage.isStalled ? C.stalled : tenthsText(stage.sent);
    case 'checking':
      return checking;
    default:
      return said;
  }
}
