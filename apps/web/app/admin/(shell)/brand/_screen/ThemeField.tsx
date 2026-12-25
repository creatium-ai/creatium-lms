'use client';

import type { LearnerThemeId } from '@open-lms/contracts';
import { CheckIcon, SectionCard } from '@open-lms/maker-ui';
import { useId, type JSX } from 'react';
import { COPY } from './copy';
import atlas from './previews/atlas.webp';
import paper from './previews/paper.webp';
import studio from './previews/studio.webp';
import * as S from './theme-styles';

/** Each theme's own home, with sample courses. */
const PREVIEWS: Readonly<Record<LearnerThemeId, string>> = {
  paper: paper.src,
  studio: studio.src,
  atlas: atlas.src,
};
const CHECK = 16;

export interface ThemeChoice {
  id: LearnerThemeId;
  name: string;
  /** Its own background picture. */
  picture: string | null;
}

interface ThemeFieldProps {
  themes: readonly ThemeChoice[];
  value: LearnerThemeId;
  onChange: (theme: LearnerThemeId) => void;
}

/** One picture for each theme. The browser's own radio buttons are under them, for the keyboard. */
export function ThemeField({ themes, value, onChange }: ThemeFieldProps): JSX.Element {
  const group = useId();
  return (
    <SectionCard title={COPY.theme} description={COPY.themeHint}>
      <S.Tiles role="radiogroup" aria-label={COPY.theme}>
        {themes.map(({ id, name }) => (
          <S.Tile key={id}>
            <input
              type="radio"
              name={group}
              value={id}
              checked={id === value}
              onChange={() => onChange(id)}
            />
            <img src={PREVIEWS[id]} alt="" width={960} height={600} />
            <S.Name>
              {name}
              <S.Check aria-hidden="true">
                <CheckIcon size={CHECK} />
              </S.Check>
            </S.Name>
          </S.Tile>
        ))}
      </S.Tiles>
    </SectionCard>
  );
}
