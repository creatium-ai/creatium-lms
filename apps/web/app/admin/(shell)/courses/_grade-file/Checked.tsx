'use client';

import type { GradeFileCheckResponse } from '@open-lms/contracts';
import { Button, Notice } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX } from 'react';
import { number } from '../../people/_copy/import';
import * as S from '../../people/_import/styles';
import * as C from './copy';
import { notUsed } from './left-out';
import { Lists } from './Lists';

export const countsOf = ({ counts }: GradeFileCheckResponse): [number, string][] => [
  [counts.new, C.TILES.new],
  [counts.existing, C.TILES.existing],
  [counts.refused, C.TILES.refused],
];

/** Why there is nothing to save. */
export const nothingText = ({ counts }: GradeFileCheckResponse): string =>
  counts.existing > 0 ? C.NOTHING_NEW : C.NOTHING_GOOD;

/** What to know about the file itself, when there is something. */
function AboutFile({ check }: { check: GradeFileCheckResponse }): JSX.Element {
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

export interface CheckedProps {
  file: string;
  check: GradeFileCheckResponse;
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
        <Notice tone="info">{useful ? C.LEARNERS_SEE : nothingText(check)}</Notice>
        <AboutFile check={check} />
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
