'use client';

import { CheckIcon } from '@open-lms/maker-ui';
import { useId, type JSX } from 'react';
import * as S from './objectives-styles';

const TITLE = 'What they learn';

export interface ObjectivesProps {
  objectives: readonly string[];
  /** Part of the details card, and quieter: no card of its own. */
  inCard?: boolean;
}

/** What people learn in the course, with a check mark a line. Nothing when it says none. */
export function Objectives({ objectives, inCard }: ObjectivesProps): JSX.Element | null {
  const id = useId();
  if (objectives.length === 0) {
    return null;
  }
  const Section = inCard ? S.Quiet : S.Learned;
  const Title = inCard ? S.QuietTitle : S.Title;
  return (
    <Section role={inCard ? 'group' : 'region'} aria-labelledby={id}>
      <Title id={id}>{TITLE}</Title>
      <S.List>
        {objectives.map((line, index) => (
          <li key={index}>
            <CheckIcon size={16} />
            <span>{line}</span>
          </li>
        ))}
      </S.List>
    </Section>
  );
}
