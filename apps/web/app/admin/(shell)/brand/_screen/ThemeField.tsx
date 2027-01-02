'use client';

import type { BrandLook, LearnerThemeId } from '@open-lms/contracts';
import { useId, type JSX, type ReactNode } from 'react';
import { COPY, THEME_LINES } from './copy';
import { VisuallyHidden } from '../../../_ui/parts';
import { NotLiveYet } from './LiveState';
import { Preview } from './Preview';
import * as S from './theme-styles';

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
  /** Whether a change is saved, beside the title. */
  state?: ReactNode;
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
export function ThemeField(props: ThemeFieldProps): JSX.Element {
  const { themes, look, value, live, onChange, state } = props;
  const group = useId();
  const title = <ThemeTitle live={value === live} />;
  return (
    <S.Group aria-label={COPY.theme}>
      <S.Head>
        <h2>{title}</h2>
        {state}
      </S.Head>
      <VisuallyHidden>{COPY.themeHint}</VisuallyHidden>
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
              </S.Name>
              <VisuallyHidden id={`${group}-${id}-line`}>{THEME_LINES[id]}</VisuallyHidden>
            </S.About>
          </S.Tile>
        ))}
      </S.Tiles>
    </S.Group>
  );
}
