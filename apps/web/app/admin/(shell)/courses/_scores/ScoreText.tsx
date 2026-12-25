import { Lozenge } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { scoreParts, type Score } from './score-words';
import * as S from './styles';

/** One score where it has a place of its own: the figure, then the verdict in words. */
export function ScoreText({ score }: { score: Score }): JSX.Element {
  const { amount, verdict } = scoreParts(score);
  return (
    <S.Line>
      {amount}
      {amount !== null && verdict !== null ? ' ' : null}
      {verdict === null ? null : (
        <Lozenge tone={score.verdict === 'passed' ? 'success' : 'error'}>{verdict}</Lozenge>
      )}
    </S.Line>
  );
}
