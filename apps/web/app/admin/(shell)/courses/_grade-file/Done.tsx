'use client';

import type { GradeFileCheckResponse, GradeFileResponse } from '@open-lms/contracts';
import { Button } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, type JSX } from 'react';
import { refreshAfterChange } from '../../../../_update/old-page';
import * as S from '../../people/_import/styles';
import { gradebookPath } from '../_gradebook/address';
import * as C from './copy';
import { GetLeftOut } from './Lists';

export interface DoneProps {
  courseId: string;
  check: GradeFileCheckResponse;
  answer: GradeFileResponse;
  lost: boolean;
  onAnother: () => void;
}

/** What was saved. After a lost answer everything can be there from the try before. */
export function Done({ courseId, check, answer, lost, onAnother }: DoneProps): JSX.Element {
  const router = useRouter();
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    title.current?.focus();
    // The gradebook kept for Back was made before these scores.
    refreshAfterChange(router);
  }, [router]);
  const { corrected, leftOut } = answer;
  const others = C.leftOutText(leftOut);
  return (
    <S.Panel>
      <S.Heading>
        <S.Title ref={title} tabIndex={-1}>
          {lost && corrected === 0 ? C.THERE_TITLE : C.savedTitle(corrected)}
        </S.Title>
        {others ? <S.Soft>{others}</S.Soft> : null}
      </S.Heading>
      <S.Buttons>
        {leftOut > 0 ? <GetLeftOut main check={check} label={C.getLeftOut(leftOut)} /> : null}
        <Button
          variant={leftOut > 0 ? 'secondary' : 'primary'}
          onClick={() => router.push(gradebookPath(courseId))}
        >
          {C.SEE_GRADEBOOK}
        </Button>
        <Button variant="tertiary" onClick={onAnother}>
          {C.ANOTHER}
        </Button>
      </S.Buttons>
    </S.Panel>
  );
}
