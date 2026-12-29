'use client';

import type { LearnerThemeId } from '@open-lms/contracts';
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
import { useWebsite } from './use-website';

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
  const { brand, site } = useWebsite(useBrand(current, fallback, { waitForPictures: true }));
  return (
    <S.Column>
      <LiveState brand={brand} />
      <BrandFields
        site={site}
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
