'use client';

import { useState, type JSX } from 'react';
import { scoreText, type Score } from '../_scores/score-words';
import * as S from './dialog-styles';
import { LEARNERS_COPY as C, showAllScores } from './learners-copy';

const FIRST = 3;

/** The first few, with what was failed before the rest: it is why the list says so. */
function firstOf(scores: readonly Score[]): Score[] {
  const failed = scores.filter(({ verdict }) => verdict === 'failed');
  const others = scores.filter(({ verdict }) => verdict !== 'failed');
  return [...failed, ...others].slice(0, FIRST);
}

/** How they did in each lesson that reported it, in the order of the course once all are shown. */
export function LessonScores({ scores }: { scores: readonly Score[] }): JSX.Element | null {
  const [isAll, setAll] = useState(false);
  const lessons = scores.filter(({ lesson }) => lesson !== null);
  if (lessons.length === 0) {
    return null;
  }
  const isLong = lessons.length > FIRST;
  return (
    <>
      <S.Heading>{lessons.length === 1 ? C.score : C.scores}</S.Heading>
      <S.Facts>
        {(isAll || !isLong ? lessons : firstOf(lessons)).map((score) => (
          <div key={score.key}>
            <dt>{score.lesson}</dt>
            <dd data-tone={score.verdict === 'failed' ? 'bad' : undefined}>{scoreText(score)}</dd>
          </div>
        ))}
      </S.Facts>
      {isLong ? (
        <S.More variant="tertiary" aria-expanded={isAll} onClick={() => setAll(!isAll)}>
          {isAll ? C.showFewer : showAllScores(lessons.length)}
        </S.More>
      ) : null}
    </>
  );
}
