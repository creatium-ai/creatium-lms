'use client';

import type { EnrolmentListResponse } from '@open-lms/contracts';
import { Button } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, type JSX } from 'react';
import { refreshAfterChange } from '../../../../_update/old-page';
import * as S from '../../people/_import/styles';
import { SEE_COURSES } from '../_copy/assign-file';
import * as C from '../_copy/enrolment-list';
import { COURSES_PATH } from '../_list/list-state';

export interface DoneProps {
  answer: EnrolmentListResponse;
  lost: boolean;
  onAnother: () => void;
}

/** What was saved, as the server counted it. */
export function Done({ answer, lost, onAnother }: DoneProps): JSX.Element {
  const router = useRouter();
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    title.current?.focus();
    // The lists kept for Back were made before these people had the courses.
    refreshAfterChange(router);
  }, [router]);
  const text = C.savedText(answer);
  return (
    <S.Panel>
      <S.Heading>
        <S.Title ref={title} tabIndex={-1}>
          {C.savedTitle(answer, lost)}
        </S.Title>
        {text ? <S.Soft>{text}</S.Soft> : null}
      </S.Heading>
      <S.Buttons>
        <Button onClick={() => router.push(COURSES_PATH)}>{SEE_COURSES}</Button>
        <Button variant="tertiary" onClick={onAnother}>
          {C.ANOTHER}
        </Button>
      </S.Buttons>
    </S.Panel>
  );
}
