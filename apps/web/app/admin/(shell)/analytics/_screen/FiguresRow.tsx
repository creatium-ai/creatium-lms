'use client';

import type { JSX } from 'react';
import { ActivityChart } from './ActivityChart';
import { ANALYTICS_PATH, type PeriodDays } from './address';
import { ProblemCard } from '../../../_list/ProblemCard';
import { More } from '../../../_ui/More';
import { VisuallyHidden } from '../../../_ui/parts';
import { FIGURES, WHAT_COUNTS, WHAT_COUNTS_TITLE } from './copy';
import type { FiguresView } from './load';
import { figuresOf } from './numbers';
import * as S from './figure-styles';

export interface FiguresRowProps {
  view: FiguresView;
  days: PeriodDays;
  busy: boolean;
}

/** The learning figures and each day of the period, or why they could not be read. */
export function FiguresRow({ view, days, busy }: FiguresRowProps): JSX.Element {
  if (view.kind === 'problem') {
    return (
      <div role="alert">
        <ProblemCard problem={view.problem} rows="learning numbers" clearHref={ANALYTICS_PATH} />
      </div>
    );
  }
  return (
    <S.Learning aria-label={FIGURES} aria-busy={busy || undefined}>
      <VisuallyHidden as="h2">{FIGURES}</VisuallyHidden>
      <S.Counted>
        <S.Figures data-busy={busy}>
          {figuresOf(view.summary, days).map(({ label, value, note }) => (
            <S.FigureCard key={label}>
              <S.Label>{label}</S.Label>
              <S.Value>{value}</S.Value>
              <S.Note>{note}</S.Note>
            </S.FigureCard>
          ))}
        </S.Figures>
        <More title={WHAT_COUNTS_TITLE}>
          <S.WhatCounts>{WHAT_COUNTS}</S.WhatCounts>
        </More>
      </S.Counted>
      <ActivityChart daily={view.summary.daily} busy={busy} />
    </S.Learning>
  );
}
