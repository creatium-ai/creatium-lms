'use client';

import type { ImportCheckResponse, ImportResponse } from '@open-lms/contracts';
import { Button, Notice } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, type JSX } from 'react';
import { refreshAfterChange } from '../../../../_update/old-page';
import * as C from '../_copy/import';
import { hereTitle, INVITE_NEW, savedTitle, wordsFor } from '../_copy/import-change';
import { PEOPLE_PATH } from '../_list/list-state';
import { AboutMarks, GetLeftOut, PeopleLimit } from './Checked';
import { CodeSteps } from './CodeSteps';
import * as S from './styles';

export interface DoneProps {
  check: ImportCheckResponse;
  result: ImportResponse;
  /** The answer never came, and a later check found everyone here. */
  rechecked?: ImportCheckResponse;
  onAnother: () => void;
}

const differs = ({ counts, overLimit }: ImportCheckResponse, result: ImportResponse): boolean =>
  counts.new !== result.added ||
  counts.changed !== result.changed ||
  counts.refused !== result.skipped ||
  overLimit !== result.overLimit;

const InviteNext = ({ added, changed }: ImportResponse): JSX.Element | null =>
  added > 0 ? <Notice tone="info">{changed > 0 ? INVITE_NEW : C.INVITE_NEXT}</Notice> : null;

/** What the import did, as the server counted it. */
export function Done({ check, result, rechecked, onAnother }: DoneProps): JSX.Element {
  const found = rechecked !== undefined;
  // Keep the original counts and sign-in steps, but offer the latest corrections.
  const leftOut = rechecked ?? check;
  const router = useRouter();
  const words = wordsFor(check);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    title.current?.focus();
    // The lists kept for Back were made before these people were added or changed.
    refreshAfterChange(router);
  }, [router]);
  const rest = C.restCopy(result, words.known);
  return (
    <S.Panel>
      <S.Heading>
        <S.Title ref={title} tabIndex={-1}>
          {found ? hereTitle(result) : savedTitle(result, words.nobody)}
        </S.Title>
        {found ? <S.Soft>{C.HERE_ABOUT}</S.Soft> : null}
        {rest ? <S.Soft>{rest}</S.Soft> : null}
      </S.Heading>
      <PeopleLimit {...result} />
      {differs(check, result) ? <Notice tone="warning">{C.CHANGED_MEANWHILE}</Notice> : null}
      {result.added > 0 ? (
        <CodeSteps check={check} found={found} signInCode={result.signInCode} />
      ) : null}
      <InviteNext {...result} />
      {check.overLimit === result.overLimit ? <AboutMarks check={leftOut} /> : null}
      <S.Buttons>
        <Button onClick={() => router.push(PEOPLE_PATH)}>{C.SEE_PEOPLE}</Button>
        {check.counts.refused > 0 && check.overLimit === result.overLimit ? (
          <GetLeftOut check={leftOut} label={C.getLeftOut(check.counts.refused)} />
        ) : null}
        <Button variant="tertiary" onClick={onAnother}>
          {C.IMPORT_ANOTHER}
        </Button>
      </S.Buttons>
    </S.Panel>
  );
}
