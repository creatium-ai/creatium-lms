'use client';

import type { JSX, ReactNode } from 'react';
import { PACKAGE_COPY as P } from '../../_package/package-copy';
import type { PackageUpload } from '../../_package/usePackageUpload';
import { PackagePart } from '../PackagePart';
import { ADD_COPY as C } from './add-copy';
import * as S from './add-styles';

export interface PackageStepProps {
  upload: PackageUpload;
  /** Which module it goes to, where there is more than one. */
  into: ReactNode;
  /** What happens before the file is sent. */
  note: string | null;
  isFull: boolean;
}

/** A zip to choose, which is sent at once, and then how far that is. */
export function PackageStep({ upload, into, note, isFull }: PackageStepProps): JSX.Element {
  const isAsking = upload.stage.kind === 'choosing' && !upload.refused?.requiresReview;
  return (
    <S.Steps>
      {isAsking && isFull ? null : <PackagePart upload={upload} hint={P.moduleHint} />}
      {isAsking ? (
        <>
          {into}
          {isFull ? null : <S.Note>{note ? `${C.startsAtOnce} ${note}` : C.startsAtOnce}</S.Note>}
        </>
      ) : null}
    </S.Steps>
  );
}
