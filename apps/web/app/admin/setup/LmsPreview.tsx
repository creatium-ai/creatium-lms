'use client';

import type { BrandLook } from '@open-lms/contracts';
import { Avatar } from '@open-lms/maker-ui';
import type { CSSProperties, JSX, ReactNode } from 'react';
import { BookMark } from '../../_brand/BookMark';
import { wordsOn } from '../../_brand/color';
import { drawnLook, paletteOf } from '../../_brand/palette';
import { BRAND } from './copy';
import { PHOTOS } from './picture';
import * as S from './preview-styles';

export interface LmsPreviewProps {
  company: string;
  logo: string | null;
  icon?: string | null;
  look: BrandLook;
  /** The learner home picture. Null: a photo of ours. */
  picture: string | null;
  person: string;
  firstName: string | null;
  large?: boolean;
  /** Something to press on the picture. */
  corner?: ReactNode;
}

/** The same colors as the learner pages: each is worked out by the same rule. */
function colorsOf(look: BrandLook): CSSProperties {
  const { rail } = paletteOf(look);
  const { accentColor } = drawnLook(look);
  return {
    '--brand': rail,
    '--on': wordsOn(rail),
    '--word': rail,
    '--accent': accentColor,
    '--on-accent': wordsOn(accentColor),
  } as CSSProperties;
}

/** The company's LMS as its people will see it, small. Only a picture: nothing in it is read out. */
export function LmsPreview(props: LmsPreviewProps): JSX.Element {
  const { company, logo, look, picture, person, firstName, large, corner } = props;
  const photo: CSSProperties = picture
    ? { backgroundImage: `url("${picture}")` }
    : { backgroundImage: `url("${PHOTOS.home.src}")`, backgroundPosition: PHOTOS.home.at };
  return (
    <S.Mini data-large={large ? '' : undefined} style={colorsOf(look)}>
      <S.Bar aria-hidden="true">
        <S.Company>
          {props.icon ? <img src={props.icon} alt="" width={16} height={16} /> : null}
          {logo ? (
            <img src={logo} alt="" />
          ) : (
            <>
              {props.icon ? null : <BookMark size={24} />}
              <span>{company}</span>
            </>
          )}
        </S.Company>
        <S.Menu>
          {BRAND.nav.map((name) => (
            <i key={name}>{name}</i>
          ))}
        </S.Menu>
        <Avatar name={person} />
      </S.Bar>
      <S.Hero aria-hidden="true">
        <S.Picture style={photo} />
        <S.Words>
          <b>{BRAND.welcome(firstName)}</b>
          <em>{BRAND.start}</em>
        </S.Words>
      </S.Hero>
      {corner ? <S.Corner>{corner}</S.Corner> : null}
    </S.Mini>
  );
}
