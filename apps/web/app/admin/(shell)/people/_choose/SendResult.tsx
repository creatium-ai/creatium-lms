'use client';

import { useEffect, useRef, type JSX } from 'react';
import * as S from '../../courses/_enrol/styles';
import type { Chosen } from './choice';
import { CHOOSE_COPY as C } from './copy';
import { summaryOf, type Answer, type Words } from './results';

export interface SendResultProps {
  answers: readonly Answer[];
  words: Words;
  /** The course or the group. */
  place: string;
  chosen: Chosen;
}

/** The count of what happened, and by name who was not done. It takes focus, so it is read out. */
export function SendResult({ answers, words, place, chosen }: SendResultProps): JSX.Element {
  const summary = useRef<HTMLParagraphElement>(null);
  const text = summaryOf(answers, words, place);
  useEffect(() => summary.current?.focus(), [text]);
  const unfinished = answers.filter(({ kind }) => kind === 'failed' || kind === 'unconfirmed');
  const label = unfinished.some(({ kind }) => kind === 'unconfirmed')
    ? words.reviewLabel
    : C.failures;
  return (
    <S.Stack>
      <S.Summary ref={summary} tabIndex={-1}>
        {text}
      </S.Summary>
      {unfinished.length === 0 ? null : (
        <S.Reasons aria-label={label}>
          {unfinished.map(({ id, why }) => (
            <li key={id}>
              {chosen.get(id)}: {why}
            </li>
          ))}
        </S.Reasons>
      )}
    </S.Stack>
  );
}
