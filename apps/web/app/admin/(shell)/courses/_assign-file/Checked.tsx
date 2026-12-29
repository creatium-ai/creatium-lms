'use client';

import type { AssignFileCheckResponse } from '@open-lms/contracts';
import { Button, Notice } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX } from 'react';
import { number } from '../../people/_copy/import';
import * as S from '../../people/_import/styles';
import * as C from '../_copy/assign-file';
import { notUsed } from './left-out';
import { Lists } from './Lists';
import * as A from './styles';

export const countsOf = ({ counts }: AssignFileCheckResponse): [number, string][] => [
  [C.toSave(counts), C.TILES.save],
  [counts.existing, C.TILES.existing],
  [counts.refused, C.TILES.refused],
];

/** What saving does that is not seen in the counts, in one box: each on a line of its own. */
function Unseen({ check }: { check: AssignFileCheckResponse }): JSX.Element | null {
  const { counts, daysNotUsed } = check;
  const said = [
    ...(counts.returns > 0 ? [C.returnsWarning(counts.returns)] : []),
    ...(daysNotUsed > 0 ? [C.daysWarning(daysNotUsed)] : []),
  ];
  return said.length > 0 ? (
    <Notice tone="warning">
      <A.Said>
        {said.map((text) => (
          <span key={text}>{text}</span>
        ))}
      </A.Said>
    </Notice>
  ) : null;
}

/** What to know about the file itself, when there is something. */
function AboutFile({ check }: { check: AssignFileCheckResponse }): JSX.Element {
  const ignored = notUsed(check.ignoredColumns);
  return (
    <>
      {check.encoding === 'windows-1252' ? (
        <Notice tone="warning">{C.GUESSED_LETTERS}</Notice>
      ) : null}
      {ignored.length > 0 ? <Notice tone="neutral">{C.ignoredCopy(ignored)}</Notice> : null}
    </>
  );
}

/** Whether people are emailed. That cannot be taken back, so it stands out when they are. */
const Emails = ({ check }: { check: AssignFileCheckResponse }): JSX.Element =>
  C.emailsSomeone(check) ? (
    <Notice tone="info">{C.EMAILS_ON}</Notice>
  ) : (
    <S.Soft>{C.noEmails(check)}</S.Soft>
  );

/** Why there is nothing to save. */
export const nothingText = ({ counts }: AssignFileCheckResponse): string =>
  counts.existing > 0 ? C.NOTHING_NEW : C.NOTHING_GOOD;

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
          {useful ? <S.Soft>{C.CHECK_ABOUT}</S.Soft> : null}
        </S.Heading>
        <S.Counts aria-label={C.COUNTS_LABEL}>
          {countsOf(check).map(([count, what]) => (
            <li key={what}>
              <S.Count>{number(count)}</S.Count> <S.Soft as="span">{what}</S.Soft>
            </li>
          ))}
        </S.Counts>
        {useful ? null : <Notice tone="info">{nothingText(check)}</Notice>}
        <AboutFile check={check} />
        <Unseen check={check} />
        {useful ? <Emails check={check} /> : null}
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
