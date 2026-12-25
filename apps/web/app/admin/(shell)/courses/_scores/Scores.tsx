'use client';

import { useState, type JSX } from 'react';
import { scoreNote, scoresCount, type Score } from './score-words';
import { ScoresDialog } from './ScoresDialog';
import { ScoreText } from './ScoreText';
import * as S from './styles';

export interface ScoresProps {
  scores: readonly Score[];
  /** Whose or where they are, for the list of several. */
  title: string;
  /** In a line that says other things too, where the word "Score" has to be there. */
  inLine?: boolean;
}

function SeveralScores({ scores, title }: ScoresProps): JSX.Element {
  const [isOpen, setOpen] = useState(false);
  const count = scoresCount(scores.length);
  return (
    <>
      <S.Open type="button" aria-label={`${count}. ${title}`} onClick={() => setOpen(true)}>
        {count}
      </S.Open>
      {isOpen ? (
        <ScoresDialog scores={scores} title={title} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
}

/** The only score of an enrolment, with the lesson it is from under it. */
function OneScore({ score }: { score: Score }): JSX.Element {
  return (
    <>
      <ScoreText score={score} />
      {score.lesson === null ? null : <S.Lesson> {score.lesson}</S.Lesson>}
    </>
  );
}

/** One score as it is, several behind a button, and nothing where nothing was reported. */
export function Scores(props: ScoresProps): JSX.Element | null {
  const { scores, inLine = false } = props;
  const [first] = scores;
  if (first === undefined) {
    return null;
  }
  if (scores.length > 1) {
    return <SeveralScores {...props} />;
  }
  return inLine ? <>{scoreNote(first)}</> : <OneScore score={first} />;
}
