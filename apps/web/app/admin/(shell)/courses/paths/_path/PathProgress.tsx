'use client';

import type { PathReport } from '@open-lms/contracts';
import type { JSX } from 'react';
import { ActionLink } from '../../../../_ui/parts';
import { percentOfAll } from '../../../../_ui/percent';
import { LEARNERS_ID, PATH_COPY as C, peopleText } from './path-copy';
import * as S from './progress-styles';

const SIZE = 144;
const STROKE = 10;
const RADIUS = (SIZE - STROKE) / 2;

export const percentOf = ({ learners, completed }: PathReport): number =>
  learners === 0 ? 0 : percentOfAll(completed, learners);

/** The share as a ring. The number in it says the same, so it is hidden from screen readers. */
const Ring = ({ percent }: { percent: number }): JSX.Element => (
  <svg viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true" focusable="false">
    <circle cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} pathLength={100} strokeWidth={STROKE} />
    {percent === 0 ? null : (
      <circle
        data-done
        cx={SIZE / 2}
        cy={SIZE / 2}
        r={RADIUS}
        pathLength={100}
        strokeWidth={STROKE}
        strokeDasharray={`${percent} 100`}
      />
    )}
  </svg>
);

/** How many finished the path, how many have it and how many are late. */
export function PathProgress({ report }: { report: PathReport }): JSX.Element {
  const percent = percentOf(report);
  return (
    <S.Progress role="group" aria-label={C.progress}>
      <S.Share>
        <Ring percent={percent} />
        <p>
          <b>{percent}%</b> {C.completed}
        </p>
      </S.Share>
      <S.People>{peopleText(report)}</S.People>
      <ActionLink href={`#${LEARNERS_ID}`}>{C.seeLearners}</ActionLink>
    </S.Progress>
  );
}
