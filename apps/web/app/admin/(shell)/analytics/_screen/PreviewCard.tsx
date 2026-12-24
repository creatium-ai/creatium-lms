'use client';

import { ArrowRightIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ProblemCard } from '../../../_list/ProblemCard';
import type { ListProblem } from '../../../_list/problem';
import { SeeAll } from '../../../_ui/home-styles';
import { LOW_NOTE, SEE_ALL, type ListWords } from './copy';
import type { ProgressBar } from './numbers';
import { ProgressBars } from './ProgressBars';
import * as S from './styles';

export interface PreviewCardProps {
  words: ListWords;
  bars: readonly ProgressBar[];
  hrefOf: (bar: ProgressBar) => string;
  /** The way to the whole list, when there is more than this card shows. */
  allHref: string | null;
  busy: boolean;
}

/** The first few teams or courses, with the way to the rest. */
export function PreviewCard(props: PreviewCardProps): JSX.Element {
  const { words, bars, hrefOf, allHref, busy } = props;
  return (
    <S.BarsCard>
      <S.CardHead>
        <S.CardTitle>{words.title}</S.CardTitle>
        {allHref === null ? null : (
          <SeeAll href={allHref} aria-label={`${SEE_ALL}: ${words.title}`}>
            {SEE_ALL}
            <ArrowRightIcon size={16} />
          </SeeAll>
        )}
      </S.CardHead>
      {bars.length === 0 ? (
        <S.Small>{words.empty.none.title}</S.Small>
      ) : (
        <ProgressBars label={words.list} bars={bars} hrefOf={hrefOf} busy={busy} />
      )}
      {bars.some(({ low }) => low) ? <S.Small>{LOW_NOTE}</S.Small> : null}
    </S.BarsCard>
  );
}

interface PartProblemProps {
  problem: ListProblem;
  words: ListWords;
  clearHref: string;
}

/** Why the teams or the courses could not be read. */
export const PartProblem = ({ problem, words, clearHref }: PartProblemProps): JSX.Element => (
  <div role="alert">
    <ProblemCard problem={problem} rows={words.rows} clearHref={clearHref} />
  </div>
);
