'use client';

import { useEffect, useState, type JSX } from 'react';
import { CoursePicture } from '../_cover/CoursePicture';
import { NEW_COPY as C } from './new-copy';
import * as S from './new-styles';

const PAUSE_MS = 600;

/** The name once typing has stopped, so the picture does not change with every letter. */
function useSettled(name: string): string {
  const [settled, setSettled] = useState(name);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(name), PAUSE_MS);
    return () => clearTimeout(timer);
  }, [name]);
  return settled;
}

/** The picture the course is going to have, beside its details where there is room. */
export function CoverCard({ title }: { title: string }): JSX.Element {
  const name = useSettled(title);
  return (
    <S.Cover>
      <CoursePicture course={{ title: name, thumbnailUrl: null }} />
      <div>
        <S.CoverTitle>{C.coverTitle}</S.CoverTitle>
        <S.Lead>{C.coverLead}</S.Lead>
      </div>
    </S.Cover>
  );
}
