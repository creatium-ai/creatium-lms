'use client';

import { Button } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, type JSX } from 'react';
import { refreshAfterChange } from '../../../../_update/old-page';
import * as S from '../../people/_import/styles';
import * as C from '../_copy/spreadsheet';
import { COURSES_PATH } from '../_list/list-state';

const DRAFTS = `${COURSES_PATH}?status=draft`;

/** How many courses are saved, as the server counted them. */
export function Done(props: { courses: number; onAnother: () => void }): JSX.Element {
  const { courses, onAnother } = props;
  const router = useRouter();
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    title.current?.focus();
    // The list kept for Back was made before these courses were.
    refreshAfterChange(router);
  }, [router]);
  return (
    <S.Panel>
      <S.Heading>
        <S.Title ref={title} tabIndex={-1}>
          {C.savedTitle(courses)}
        </S.Title>
        <S.Soft>{C.SAVED_ABOUT}</S.Soft>
      </S.Heading>
      <S.Buttons>
        <Button onClick={() => router.push(DRAFTS)}>{C.SEE_DRAFTS}</Button>
        <Button variant="tertiary" onClick={onAnother}>
          {C.IMPORT_ANOTHER}
        </Button>
      </S.Buttons>
    </S.Panel>
  );
}
