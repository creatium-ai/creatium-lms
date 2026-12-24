'use client';

import { Button, PageHeader } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { BrandView } from '../../../../_api/brand';
import { VisuallyHidden } from '../../../_ui/parts';
import { BrandFields } from './BrandFields';
import { COPY } from './copy';
import { Outcome } from './Outcome';
import * as S from './styles';
import { useBrand } from './use-brand';

export interface BrandScreenProps {
  current: BrandView;
  /** The learner theme's own background picture. */
  standard: string | null;
  /** The logo people see until the organisation has its own. */
  logo: string;
  ownAddress?: boolean;
}

/** The colors, the logo and the picture behind the learner screens. */
export function BrandScreen({
  current,
  standard,
  logo,
  ownAddress,
}: BrandScreenProps): JSX.Element {
  const brand = useBrand(current);
  const publish = (
    <Button
      disabled={!brand.changed}
      loading={brand.busy}
      busyLabel={COPY.publishing}
      onClick={() => void brand.publish()}
    >
      {COPY.publish}
    </Button>
  );
  return (
    <S.Column>
      <PageHeader
        title={COPY.title}
        description={brand.changed ? COPY.unpublished : COPY.current}
        actions={publish}
      />
      {/* A phone shows no description, so Publish stays where it is; this is still read out. */}
      <VisuallyHidden role="status">{brand.changed ? COPY.unpublished : ''}</VisuallyHidden>
      <Outcome message={brand.message} />
      <BrandFields brand={brand} standard={standard} logo={logo} ownAddress={ownAddress} />
    </S.Column>
  );
}
