'use client';

import type { LearnerThemeId } from '@open-lms/contracts';
import { PageHeader } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { BrandView } from '../../../../_api/brand';
import { ADMIN_HOME } from '../../../_menu/menu';
import { LeaveQuestion } from '../../people/_import/LeaveQuestion';
import { BrandFields } from './BrandFields';
import { COPY } from './copy';
import { LiveState } from './LiveState';
import * as S from './styles';
import type { ThemeChoice } from './ThemeField';
import { useBrand } from './use-brand';

export interface BrandScreenProps {
  current: BrandView;
  themes: readonly ThemeChoice[];
  /** The theme learners see while none was picked. */
  fallback: LearnerThemeId;
  /** The logo people see until the organisation has its own. */
  logo: string;
  ownAddress?: boolean;
  previewFonts?: boolean;
}

/** The learner theme, the logo, the color and the pictures. */
export function BrandScreen({
  current,
  themes,
  fallback,
  logo,
  ownAddress,
  previewFonts,
}: BrandScreenProps): JSX.Element {
  const brand = useBrand(current, fallback);
  return (
    <S.Column>
      <PageHeader title={COPY.title} description={COPY.about} />
      <LiveState brand={brand} />
      <BrandFields
        brand={brand}
        themes={themes}
        logo={logo}
        ownAddress={ownAddress}
        previewFonts={previewFonts}
      />
      {brand.changed ? (
        <LeaveQuestion words={brand.busy ? COPY.leavingBusy : COPY.leaving} home={ADMIN_HOME} />
      ) : null}
    </S.Column>
  );
}
