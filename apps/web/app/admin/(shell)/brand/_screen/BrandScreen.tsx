'use client';

import type { LearnerThemeId } from '@open-lms/contracts';
import { Button, PageHeader } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { BrandView } from '../../../../_api/brand';
import { Fact, PageStack } from '../../../_ui/parts';
import { BrandFields } from './BrandFields';
import { COPY } from './copy';
import { Outcome } from './Outcome';
import type { ThemeChoice } from './ThemeField';
import { useBrand } from './use-brand';

export interface BrandScreenProps {
  current: BrandView;
  themes: readonly ThemeChoice[];
  /** The theme learners see while none was picked. */
  fallback: LearnerThemeId;
}

/** The learner theme, the colors, the logo and the picture behind the learner screens. */
export function BrandScreen({ current, themes, fallback }: BrandScreenProps): JSX.Element {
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
    <PageStack>
      <PageHeader
        title={COPY.title}
        description={brand.changed ? <Fact>{COPY.unpublished}</Fact> : COPY.current}
        actions={publish}
      />
      <Outcome message={brand.message} />
      <BrandFields brand={brand} themes={themes} />
    </PageStack>
  );
}
