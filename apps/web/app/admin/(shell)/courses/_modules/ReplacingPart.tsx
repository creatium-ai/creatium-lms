'use client';

import type { JSX } from 'react';
import { PACKAGE_COPY as P } from '../_package/package-copy';
import { ReplacedMeanwhile } from '../_package/ReplacedMeanwhile';
import type { Replacing } from '../_package/useReplacing';
import { PackageArea } from './package-part-styles';
import { PackagePart, type PackagePartProps } from './PackagePart';

type ReplacingPartProps = PackagePartProps & { upload: Replacing };

/** The upload into a lesson, and what is said when someone else changed its package first. */
export const ReplacingPart = (props: ReplacingPartProps): JSX.Element => {
  const { replaced } = props.upload;
  return (
    <PackageArea>
      {replaced ? <ReplacedMeanwhile {...replaced} gone={P.replaced.goneLesson} /> : null}
      <PackagePart {...props} />
    </PackageArea>
  );
};
