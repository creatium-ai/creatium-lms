'use client';

import type { EnrolmentListCheckResponse } from '@open-lms/contracts';
import { Button, Notice } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX } from 'react';
import { number } from '../../people/_copy/import';
import * as S from '../../people/_import/styles';
import * as F from '../_assign-file/styles';
import * as A from '../_copy/assign-file';
import * as C from '../_copy/enrolment-list';
import { Lists } from './Lists';

/** What saving does that is easy to miss in the counts. */
export const warningsOf = ({ counts }: EnrolmentListCheckResponse): string[] => [
  ...(counts.removes > 0 ? [C.takesWarning(counts.removes)] : []),
  ...(counts.returns > 0 ? [A.returnsWarning(counts.returns)] : []),
];

/** What to know about the file and about what it does, when there is something. */
function Notices({ check }: { check: EnrolmentListCheckResponse }): JSX.Element {
  const { encoding, ignoredColumns } = check;
  const warnings = warningsOf(check);
  const emails = C.emailsText(check);
  return (
    <>
      {check.seen ? null : <Notice tone="info">{C.nothingText(check)}</Notice>}
      {encoding === 'windows-1252' ? <Notice tone="warning">{A.GUESSED_LETTERS}</Notice> : null}
      {ignoredColumns.length > 0 ? (
        <Notice tone="neutral">{A.ignoredCopy(ignoredColumns)}</Notice>
      ) : null}
      {warnings.length > 0 ? (
        <Notice tone="warning">
          <F.Said>
            {warnings.map((text) => (
              <span key={text}>{text}</span>
            ))}
          </F.Said>
        </Notice>
      ) : null}
      {emails ? <S.Soft>{emails}</S.Soft> : null}
    </>
  );
}

export interface CheckedProps {
  file: string;
  check: EnrolmentListCheckResponse;
  onSave: () => void;
  onAnother: () => void;
}

/** What saving the list will do, before it does it. */
export function Checked({ file, check, onSave, onAnother }: CheckedProps): JSX.Element {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  const useful = check.seen !== undefined;
  return (
    <>
      <S.Panel>
        <S.Heading>
          <S.Title ref={title} tabIndex={-1}>
            {A.checkTitle(file)}
          </S.Title>
          {useful ? <S.Soft>{A.CHECK_ABOUT}</S.Soft> : null}
        </S.Heading>
        <S.Counts aria-label={A.COUNTS_LABEL}>
          {C.tilesOf(check).map(([count, what]) => (
            <li key={what}>
              <S.Count>{number(count)}</S.Count> <S.Soft as="span">{what}</S.Soft>
            </li>
          ))}
        </S.Counts>
        <Notices check={check} />
        <S.Buttons>
          {useful ? <Button onClick={onSave}>{C.saveLabel(check.counts)}</Button> : null}
          <Button variant={useful ? 'tertiary' : 'primary'} onClick={onAnother}>
            {A.CHOOSE_ANOTHER}
          </Button>
        </S.Buttons>
      </S.Panel>
      <Lists check={check} />
    </>
  );
}
