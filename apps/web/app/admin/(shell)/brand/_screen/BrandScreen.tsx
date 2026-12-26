'use client';

import type { LearnerThemeId } from '@open-lms/contracts';
import { Button, PageHeader } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { BrandView } from '../../../../_api/brand';
import { VisuallyHidden } from '../../../_ui/parts';
import { BrandFields } from './BrandFields';
import { COPY } from './copy';
import { Outcome } from './Outcome';
import * as S from './styles';
import type { ThemeChoice } from './ThemeField';
import { useBrand } from './use-brand';
import { WebsitePreview } from './WebsitePreview';

export interface BrandScreenProps {
  current: BrandView;
  themes: readonly ThemeChoice[];
  /** The theme learners see while none was picked. */
  fallback: LearnerThemeId;
  /** The logo people see until the organisation has its own. */
  logo: string;
  ownAddress?: boolean;
}

/** The learner theme, the logo, the color and the pictures. */
export function BrandScreen({
  current,
  themes,
  fallback,
  logo,
  ownAddress,
}: BrandScreenProps): JSX.Element {
  const brand = useBrand(current, fallback);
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
      <WebsitePreview brand={brand} ownAddress={ownAddress} />
      <BrandFields brand={brand} themes={themes} logo={logo} ownAddress={ownAddress} />
    </S.Column>
  );
}
