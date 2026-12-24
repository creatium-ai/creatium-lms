'use client';

import type { JSX } from 'react';
import { CoverPicker } from '../_cover/CoverPicker';
import { addressOf } from '../_cover/own-picture';
import * as S from './new-styles';
import type { NewCourseState } from './useNewCourse';

type CoverCardProps = Pick<NewCourseState, 'values' | 'upload' | 'set' | 'setUpload'>;

/** The picture the course is going to have, beside its details where there is room. */
export function CoverCard({ values, upload, set, setUpload }: CoverCardProps): JSX.Element {
  return (
    <S.Cover>
      <CoverPicker
        title={values.title}
        photo={values.coverPhoto}
        own={addressOf(upload)}
        onPhoto={(coverPhoto) => set({ coverPhoto })}
        onUpload={setUpload}
      />
    </S.Cover>
  );
}
