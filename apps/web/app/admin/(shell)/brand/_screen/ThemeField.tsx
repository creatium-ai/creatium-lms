'use client';

import type { BrandLook, LearnerThemeId } from '@open-lms/contracts';
import { CheckIcon, Lozenge, SectionCard } from '@open-lms/maker-ui';
import { useId, type JSX } from 'react';
import { COPY, THEME_LINES } from './copy';
import { PartTitle } from './LiveState';
import { Preview } from './Preview';
import * as S from './theme-styles';

const CHECK = 16;

export interface ThemeChoice {
  id: LearnerThemeId;
  name: string;
  /** Its own background picture. */
  picture: string | null;
}

interface ThemeFieldProps {
  themes: readonly ThemeChoice[];
  /** The colors chosen on this page, which the pictures are drawn in. */
  look: BrandLook;
  value: LearnerThemeId;
  /** The one learners see now. */
  live: LearnerThemeId;
  onChange: (theme: LearnerThemeId) => void;
}

/** One picture for each theme. The browser's own radio buttons are under them, for the keyboard. */
export function ThemeField({ themes, look, value, live, onChange }: ThemeFieldProps): JSX.Element {
  const group = useId();
  return (
    <SectionCard
      title={<PartTitle isLive={value === live}>{COPY.theme}</PartTitle>}
      description={COPY.themeHint}
    >
      <S.Tiles role="radiogroup" aria-label={COPY.theme}>
        {themes.map(({ id, name }) => (
          <S.Tile key={id}>
            <input
              type="radio"
              name={group}
              value={id}
              aria-labelledby={`${group}-${id}`}
              aria-describedby={`${group}-${id}-line`}
              checked={id === value}
              onChange={() => onChange(id)}
            />
            <Preview theme={id} look={look} />
            <S.About>
              <S.Name>
                <span id={`${group}-${id}`}>{name}</span>
                {id === live && value !== live ? (
                  <Lozenge tone="success">{COPY.live}</Lozenge>
                ) : null}
                <S.Check aria-hidden="true">
                  <CheckIcon size={CHECK} />
                </S.Check>
              </S.Name>
              <S.Line id={`${group}-${id}-line`}>{THEME_LINES[id]}</S.Line>
            </S.About>
          </S.Tile>
        ))}
      </S.Tiles>
    </SectionCard>
  );
}
