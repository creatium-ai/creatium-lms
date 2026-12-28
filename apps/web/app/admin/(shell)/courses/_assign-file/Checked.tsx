'use client';

import type { AssignFileCheckResponse } from '@open-lms/contracts';
import { Button, Notice } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX } from 'react';
import { number } from '../../people/_copy/import';
import * as S from '../../people/_import/styles';
import * as C from '../_copy/assign-file';
import { notUsed } from './left-out';
import { Lists } from './Lists';

export const countsOf = ({ counts }: AssignFileCheckResponse): [number, string][] => [
  [C.toSave(counts), C.TILES.save],
  [counts.existing, C.TILES.existing],
  [counts.refused, C.TILES.refused],
];

/** What to look at before going on, when there is something. */
function Warnings({ check }: { check: AssignFileCheckResponse }): JSX.Element {
  const { encoding, counts, daysNotUsed } = check;
  const ignored = notUsed(check.ignoredColumns);
  return (
    <>
      {counts.returns > 0 ? (
        <Notice tone="warning">{C.returnsWarning(counts.returns)}</Notice>
      ) : null}
      {daysNotUsed > 0 ? <Notice tone="warning">{C.daysWarning(daysNotUsed)}</Notice> : null}
      {encoding === 'windows-1252' ? <Notice tone="warning">{C.GUESSED_LETTERS}</Notice> : null}
      {ignored.length > 0 ? <Notice tone="neutral">{C.ignoredCopy(ignored)}</Notice> : null}
    </>
  );
}

function whatHappens({ counts, courseEmails }: AssignFileCheckResponse): string {
  if (C.toSave(counts) > 0) {
    return courseEmails ? C.EMAILS_ON : C.EMAILS_OFF;
  }
  return counts.existing > 0 ? C.NOTHING_NEW : C.NOTHING_GOOD;
}

export interface CheckedProps {
  file: string;
  check: AssignFileCheckResponse;
  onSave: () => void;
  onAnother: () => void;
}

/** What saving the file will do, before it does it. */
export function Checked({ file, check, onSave, onAnother }: CheckedProps): JSX.Element {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  const useful = check.seen !== undefined;
  return (
    <>
      <S.Panel>
        <S.Heading>
          <S.Title ref={title} tabIndex={-1}>
            {C.checkTitle(file)}
          </S.Title>
          <S.Soft>{C.checkAbout(useful)}</S.Soft>
        </S.Heading>
        <S.Counts aria-label={C.COUNTS_LABEL}>
          {countsOf(check).map(([count, what]) => (
            <li key={what}>
              <S.Count>{number(count)}</S.Count> <S.Soft as="span">{what}</S.Soft>
            </li>
          ))}
        </S.Counts>
        <Warnings check={check} />
        <Notice tone="info">{whatHappens(check)}</Notice>
        <S.Buttons>
          {useful ? <Button onClick={onSave}>{C.saveLabel(check.counts)}</Button> : null}
          <Button variant={useful ? 'tertiary' : 'primary'} onClick={onAnother}>
            {C.CHOOSE_ANOTHER}
          </Button>
        </S.Buttons>
      </S.Panel>
      <Lists check={check} />
    </>
  );
}
