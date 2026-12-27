'use client';

import { FileDrop, Notice } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX, type ReactNode } from 'react';
import { StorageText } from '../_deleted/StorageText';
import { tenthsText } from '../_upload/amounts';
import { PACKAGE_COPY as C } from './package-copy';
import type { PackageState, Stage } from './run';
import * as S from './styles';

const ACCEPT = '.zip,application/zip,application/x-zip-compressed';

export type RefusedProps = NonNullable<PackageState['refused']> & {
  /** What can be done about it right here. */
  action?: ReactNode;
};

/** Why the last file was not added. Focus comes here, since what had it is gone. */
export function Refused({ fileName, reasons, action }: RefusedProps): JSX.Element {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  return (
    <Notice tone="warning">
      <S.RefusedTitle ref={title} tabIndex={-1}>
        {C.refused(fileName)}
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
  hint?: string;
  /** The button that had focus went with the upload that was cancelled. */
  takeFocus: boolean;
}

/** Where a zip is dropped or chosen. */
export function Choosing({ onChoose, hint = C.hint, takeFocus }: ChoosingProps): JSX.Element {
  const area = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (takeFocus) {
      area.current?.focus();
    }
  }, [takeFocus]);
  return (
    <S.Area ref={area} tabIndex={-1}>
      <FileDrop
        label={C.file}
        hint={hint}
        dropText={C.drop}
        buttonLabel={C.choose}
        accept={ACCEPT}
        messages={{ type: (file) => C.notZip(file.name) }}
        value={null}
        onChange={(file) => (file ? onChoose(file) : undefined)}
      />
    </S.Area>
  );
}

/** What a screen reader hears: each tenth of the way, and every change of state. Not each percent. */
export function saidOf(stage: Stage, said: string): string {
  switch (stage.kind) {
    case 'looking':
      return C.looking;
    case 'saving':
      return C.saving;
    case 'sending':
      return stage.isStalled ? C.stalled : tenthsText(stage.sent);
    case 'checking':
      return C.checkingTitle;
    default:
      return said;
  }
}
