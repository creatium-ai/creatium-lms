'use client';

import { Tooltip } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ActivityChart } from './ActivityChart';
import { ANALYTICS_PATH, type PeriodDays } from './address';
import { ProblemCard } from '../../../_list/ProblemCard';
import { VisuallyHidden } from '../../../_ui/parts';
import { FIGURES, WHAT_COUNTS } from './copy';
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
      <S.Figures data-busy={busy}>
        {figuresOf(view.summary, days).map(({ label, value, note }) => (
          <Tooltip key={label} title={note}>
            <S.FigureCard tabIndex={0}>
              <S.Label>{label}</S.Label>
              <VisuallyHidden as="dd">{note}</VisuallyHidden>
              <S.Value>{value}</S.Value>
            </S.FigureCard>
          </Tooltip>
        ))}
      </S.Figures>
      <S.WhatCounts>{WHAT_COUNTS}</S.WhatCounts>
      <ActivityChart daily={view.summary.daily} busy={busy} />
    </S.Learning>
  );
}
