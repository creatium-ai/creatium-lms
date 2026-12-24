'use client';

import { CheckIcon } from '@open-lms/maker-ui';
import { useId, type JSX } from 'react';
import * as S from './objectives-styles';

const TITLE = 'What they learn';

interface ObjectivesProps {
  objectives: readonly string[];
}

/** What people learn in the course, in its details, with a check mark a line. */
export function Objectives({ objectives }: ObjectivesProps): JSX.Element | null {
  const id = useId();
  if (objectives.length === 0) {
    return null;
  }
  return (
    <S.Quiet role="group" aria-labelledby={id}>
      <S.QuietTitle id={id}>{TITLE}</S.QuietTitle>
      <S.List>
        {objectives.map((line, index) => (
          <li key={index}>
            <CheckIcon size={16} />
            <span>{line}</span>
          </li>
        ))}
      </S.List>
    </S.Quiet>
  );
}
