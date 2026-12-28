'use client';

import type { AssignFileCheckResponse, AssignFileResponse } from '@open-lms/contracts';
import { Button, Notice } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, type JSX } from 'react';
import * as S from '../../people/_import/styles';
import * as C from '../_copy/assign-file';
import { COURSES_PATH } from '../_list/list-state';
import { AboutMarks, GetLeftOut } from './Lists';

export interface DoneProps {
  check: AssignFileCheckResponse;
  answer: AssignFileResponse;
  lost: boolean;
  onAnother: () => void;
}

/**
 * What was saved, as the server counted it. After a lost answer the server finds everything there:
 * the try before this one saved what the check showed.
 */
function resultOf({ check: { counts }, answer, lost }: DoneProps) {
  const saved = answer.assigned + answer.returned + answer.also;
  return lost && saved === 0
    ? { saved: C.toSave(counts), rest: { ...answer, existing: counts.existing } }
    : { saved, rest: answer };
}

export function Done(props: DoneProps): JSX.Element {
  const { check, onAnother } = props;
  const router = useRouter();
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    title.current?.focus();
    // The lists kept for Back were made before these people had the courses.
    router.refresh();
  }, [router]);
  const { saved, rest } = resultOf(props);
  const others = C.restText(rest);
  const { refused } = check.counts;
  return (
    <S.Panel>
      <S.Heading>
        <S.Title ref={title} tabIndex={-1}>
          {C.savedTitle(saved)}
        </S.Title>
        {others ? <S.Soft>{others}</S.Soft> : null}
      </S.Heading>
      {saved > 0 ? (
        <Notice tone="info">{C.emailsSomeone(check) ? C.EMAILS_SENT : C.noEmails(check)}</Notice>
      ) : null}
      <AboutMarks check={check} />
      <S.Buttons>
        {refused > 0 ? <GetLeftOut main check={check} label={C.getLeftOut(refused)} /> : null}
        <Button
          variant={refused > 0 ? 'secondary' : 'primary'}
          onClick={() => router.push(COURSES_PATH)}
        >
          {C.SEE_COURSES}
        </Button>
        <Button variant="tertiary" onClick={onAnother}>
          {C.ANOTHER}
        </Button>
      </S.Buttons>
    </S.Panel>
  );
}
