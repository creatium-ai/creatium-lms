'use client';

import { Button } from '@open-lms/maker-ui';
import { useMemo, type JSX, type ReactNode } from 'react';
import { pageLms } from '../../../../../_lms/page-lms';
import { loadPackagesFor } from '../../_library/package-pick/load-packages';
import { PackagePicker } from '../../_library/package-pick/PackagePicker';
import { PACKAGE_COPY as P } from '../../_package/package-copy';
import { useLibraryTakesPackages } from '../../_package/PackagesStatus';
import type { PackageUpload } from '../../_package/usePackageUpload';
import { PackagePart } from '../PackagePart';
import { ADD_COPY as C, LIBRARY_PACKAGE as L } from './add-copy';
import * as S from './add-styles';
import type { LibraryPackage } from './useLibraryPackage';

export interface PackageStepProps {
  upload: PackageUpload;
  library: LibraryPackage;
  /** Which module it goes to, where there is more than one. */
  into: ReactNode;
  /** What happens before the file is sent. */
  note: string | null;
  isFull: boolean;
}

/** The way to a package that is in the library already. The course is saved on the way there. */
function FromLibrary({ library }: { library: LibraryPackage }): JSX.Element | null {
  return useLibraryTakesPackages() ? (
    <S.Aside>
      <span>{L.lead}</span>
      <Button
        type="button"
        variant="secondary"
        loading={library.isBusy}
        onClick={() => void library.open()}
      >
        {L.choose}
      </Button>
    </S.Aside>
  ) : null;
}

/** What is asked before a file is chosen. */
function Asking({ library, into, note, isFull }: Omit<PackageStepProps, 'upload'>): JSX.Element {
  return (
    <>
      {into}
      {isFull ? null : <S.Note>{note ? `${C.startsAtOnce} ${note}` : C.startsAtOnce}</S.Note>}
      {isFull ? null : <FromLibrary library={library} />}
    </>
  );
}

/** A zip to choose, which is sent at once, and then how far that is. Or one from the library. */
export function PackageStep(props: PackageStepProps): JSX.Element {
  const { upload, library, isFull } = props;
  const load = useMemo(() => loadPackagesFor(pageLms() ?? ''), []);
  const { target, onAttached, onReview, setBusy } = library;
  if (target) {
    return (
      <PackagePicker
        {...{ target, load, onAttached }}
        onReview={(modules) => void onReview(modules)}
        onSending={setBusy}
      />
    );
  }
  const isAsking = upload.stage.kind === 'choosing' && !upload.refused?.requiresReview;
  return (
    <S.Steps>
      {isAsking && isFull ? null : (
        <PackagePart upload={upload} hint={P.moduleHint} disabled={library.isBusy} />
      )}
      {isAsking ? <Asking {...props} /> : null}
    </S.Steps>
  );
}
