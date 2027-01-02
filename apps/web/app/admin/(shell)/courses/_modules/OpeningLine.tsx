'use client';

import { useContext, type JSX } from 'react';
import { OpeningDay } from '../../../../_ui/OpeningDay';
import { useIsClient } from '../../../../_ui/useIsClient';
import { afterText, CONDITION_COPY } from './conditions';
import { afterStart, type DraftOpening } from './opening';
import { PartsContext, type Parts } from './parts';

export interface OpeningLineProps {
  opens: DraftOpening;
  /** What keeps it apart from the words around it. */
  before?: string;
  after?: string;
}

type Opens = NonNullable<DraftOpening>;

/** The date of it. Nothing once that has come, or without one. */
function dayOf(opens: Opens, isClient: boolean): JSX.Element | string | null {
  if ('afterDays' in opens) {
    return afterStart(opens.afterDays);
  }
  if (!('at' in opens) || (isClient && Date.parse(opens.at) <= Date.now())) {
    return null;
  }
  return <OpeningDay iso={opens.at} dayFirst />;
}

/** What comes first, after the date or without one. Its author should know when it is gone. */
function restOf({ when }: Opens, hasDay: boolean, parts: Parts): string {
  if (!when) {
    return '';
  }
  const first = afterText(when, parts);
  if (first === null) {
    return `${hasDay ? ' \u00b7 ' : ''}${CONDITION_COPY.letGo}`;
  }
  return `${hasDay ? ', and' : 'Opens'} after ${first}`;
}

/** When a lesson or a module opens, in the lists of its author. Nothing when it is open. */
export function OpeningLine(props: OpeningLineProps): JSX.Element | null {
  const { opens, before = '', after = '' } = props;
  const { parts } = useContext(PartsContext);
  const isClient = useIsClient();
  const day = opens ? dayOf(opens, isClient) : null;
  const rest = opens ? restOf(opens, day !== null, parts) : '';
  return day === null && rest === '' ? null : (
    <span>
      {before}
      {day === null ? null : <>Opens {day}</>}
      {rest}
      {after}
    </span>
  );
}
