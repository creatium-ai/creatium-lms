'use client';

import { SectionCard } from '@open-lms/maker-ui';
import type { StaticImageData } from 'next/image';
import type { JSX } from 'react';
import { VisuallyHidden } from '../../../_ui/parts';
import adminHome from '../../../_ui/photos/home.webp';
import { SIGN_IN_PHOTO } from '../../../_entry/photo';
import { ColorDots } from '../../../_brand/ColorDots';
import { COPY, PICTURE_NAMES } from './copy';
import { PictureRow } from './PictureRow';
import * as S from './styles';
import { ThemeField, type ThemeChoice } from './ThemeField';
import type { BrandDraft } from './use-brand';

const PICTURES = ['background', 'adminHome'] as const;
const COLOR_ID = 'brand-color';
const ADMIN_HOME_PHOTO = (adminHome as StaticImageData).src;

export interface BrandFieldsProps {
  brand: BrandDraft;
  themes: readonly ThemeChoice[];
  /** The logo people see until the organisation has its own. */
  logo: string;
  /** Companies have addresses of their own here, so a sign-in page can have its own picture. */
  ownAddress?: boolean;
}

/** One column: the learner theme, the logo, the color and the pictures. */
export function BrandFields({
  brand,
  themes,
  logo,
  ownAddress = false,
}: BrandFieldsProps): JSX.Element {
  const standard = themes.find(({ id }) => id === brand.theme)?.picture ?? null;
  const originals = { signIn: SIGN_IN_PHOTO, background: standard, adminHome: ADMIN_HOME_PHOTO };
  const kinds = ownAddress ? (['signIn', ...PICTURES] as const) : PICTURES;
  return (
    <S.Groups>
      <ThemeField themes={themes} value={brand.theme} onChange={brand.setTheme} />
      <SectionCard title={COPY.logo}>
        <PictureRow brand={brand} kind="logo" name={COPY.yourLogo} original={logo} />
      </SectionCard>
      <SectionCard title={COPY.color}>
        <VisuallyHidden id={COLOR_ID}>{COPY.color}</VisuallyHidden>
        <ColorDots
          labelledBy={COLOR_ID}
          value={brand.look.mainColor}
          logo={brand.pictures.logo}
          onChange={brand.setColor}
        />
      </SectionCard>
      <SectionCard title={COPY.pictures}>
        <S.Rows>
          {kinds.map((kind) => (
            <PictureRow
              key={kind}
              brand={brand}
              kind={kind}
              name={PICTURE_NAMES[kind]}
              original={originals[kind]}
            />
          ))}
        </S.Rows>
      </SectionCard>
    </S.Groups>
  );
}
