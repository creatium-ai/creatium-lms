'use client';

import type { LearnerThemeId } from '@open-lms/contracts';
import { CheckIcon, Lozenge, SectionCard } from '@open-lms/maker-ui';
import { useId, type JSX } from 'react';
import { COPY } from './copy';
import { PartTitle } from './LiveState';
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
  /** The one learners see now. */
  live: LearnerThemeId;
  onChange: (theme: LearnerThemeId) => void;
}

/** One picture for each theme. The browser's own radio buttons are under them, for the keyboard. */
export function ThemeField({ themes, value, live, onChange }: ThemeFieldProps): JSX.Element {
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
              checked={id === value}
              onChange={() => onChange(id)}
            />
            <img src={PREVIEWS[id]} alt="" width={960} height={600} />
            <S.Name>
              <span id={`${group}-${id}`}>{name}</span>
              {id === live && value !== live ? <Lozenge tone="success">{COPY.live}</Lozenge> : null}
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
