'use client';

import type { BrandLook, LearnerThemeId } from '@open-lms/contracts';
import { CheckIcon, SectionCard } from '@open-lms/maker-ui';
import { useId, type JSX } from 'react';
import { COPY, THEME_LINES } from './copy';
import { VisuallyHidden } from '../../../_ui/parts';
import { NotLiveYet } from './LiveState';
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

function ThemeTitle({ live }: { live: boolean }) {
  return (
    <>
      {COPY.theme}
      <NotLiveYet unless={live} />
    </>
  );
}

/** One picture for each theme. The browser's own radio buttons are under them, for the keyboard. */
export function ThemeField({ themes, look, value, live, onChange }: ThemeFieldProps): JSX.Element {
  const group = useId();
  const title = <ThemeTitle live={value === live} />;
  return (
    <SectionCard title={title} description={COPY.themeHint}>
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
                  <VisuallyHidden>{COPY.live}</VisuallyHidden>
                ) : null}
                <S.Check aria-hidden="true">
                  <CheckIcon size={CHECK} />
                </S.Check>
              </S.Name>
              <VisuallyHidden id={`${group}-${id}-line`}>{THEME_LINES[id]}</VisuallyHidden>
            </S.About>
          </S.Tile>
        ))}
      </S.Tiles>
    </SectionCard>
  );
}
