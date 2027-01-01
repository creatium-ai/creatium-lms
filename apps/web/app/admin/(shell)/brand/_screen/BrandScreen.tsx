'use client';

import type { LearnerThemeId } from '@open-lms/contracts';
import type { JSX } from 'react';
import type { BrandView } from '../../../../_api/brand';
import { useShowLook } from '../../../../_brand/ShownLook';
import { ADMIN_HOME } from '../../../_menu/menu';
import { LeaveQuestion } from '../../people/_import/LeaveQuestion';
import { BrandFields } from './BrandFields';
import { COPY } from './copy';
import { LiveState } from './LiveState';
import * as S from './styles';
import type { ThemeChoice } from './ThemeField';
import { useBrand, type BrandDraft } from './use-brand';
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

function leavingWords({ busy, toPublish }: BrandDraft) {
  if (busy) {
    return COPY.leavingBusy;
  }
  return toPublish.length > 0 ? COPY.leaving : COPY.leavingUnsaved;
}

/** Whether nothing is lost by leaving, once what saves itself is saved. */
async function saved(brand: BrandDraft): Promise<boolean> {
  const saving = brand.saveNow();
  return brand.toPublish.length === 0 && (await saving);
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
  const options = { waitForPictures: true, savesItself: true };
  const { brand, site } = useWebsite(useBrand(current, fallback, options));
  useShowLook(brand.shownLook);
  return (
    <S.Column>
      <LiveState brand={brand} />
      <BrandFields
        site={site}
        brand={brand}
        themes={themes}
        logo={logo}
        layout={current.layout}
        ownAddress={ownAddress}
        previewFonts={previewFonts}
      />
      {brand.changed ? (
        <LeaveQuestion words={leavingWords(brand)} home={ADMIN_HOME} save={() => saved(brand)} />
      ) : null}
    </S.Column>
  );
}
