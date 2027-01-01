'use client';

import type { BrandLook, LearnerLayout, LearnerThemeId } from '@open-lms/contracts';
import { ToggleGroup } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { LAYOUT_COPY as C } from './layout-copy';
import * as L from './layout-styles';
import { LayoutPreview } from './LayoutPreview';
import { Failure } from './Outcome';
import { Note } from './save-styles';
import * as S from './theme-styles';
import { useLayout } from './use-layout';

interface LayoutFieldProps {
  /** Missing: nothing was ever chosen. */
  saved?: LearnerLayout;
  theme: LearnerThemeId;
  look: BrandLook;
  picture: string | null;
}

const FIELDS = ['ground', 'text', 'spacing'] as const;

/** Background, text size and spacing of the learner screens. Each choice saves itself. */
export function LayoutField({ saved, ...shown }: LayoutFieldProps): JSX.Element {
  const { layout, set, note, problem } = useLayout(saved);
  return (
    <S.Group aria-label={C.title}>
      <S.Head>
        <h2>{C.title}</h2>
        <Note>
          <span role="status">{note}</span>
          {problem ? (
            <div role="alert">
              <Failure message={problem} />
            </div>
          ) : null}
        </Note>
      </S.Head>
      <L.Fields>
        <L.Choices>
          {FIELDS.map((field) => (
            <L.Choice key={field}>
              <span aria-hidden="true">{C.names[field]}</span>
              <ToggleGroup
                aria-label={C.names[field]}
                options={C.options[field]}
                value={layout[field]}
                onChange={(value) => set(field, value as LearnerLayout[typeof field])}
              />
            </L.Choice>
          ))}
        </L.Choices>
        <LayoutPreview layout={layout} {...shown} />
      </L.Fields>
    </S.Group>
  );
}
