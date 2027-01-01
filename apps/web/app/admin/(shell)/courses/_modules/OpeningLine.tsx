'use client';

import type { JSX } from 'react';
import { OpeningDay } from '../../../../_ui/OpeningDay';
import { useIsClient } from '../../../../_ui/useIsClient';
import { afterStart, type DraftOpening } from './opening';

export interface OpeningLineProps {
  opens: DraftOpening;
  /** What keeps it apart from the words around it. */
  before?: string;
  after?: string;
}

/** When a lesson or a module opens, in the lists of its author. Nothing once its day has come. */
export function OpeningLine(props: OpeningLineProps): JSX.Element | null {
  const { opens, before = '', after = '' } = props;
  const isClient = useIsClient();
  if (!opens) {
    return null;
  }
  if ('afterDays' in opens) {
    return <span>{`${before}Opens ${afterStart(opens.afterDays)}${after}`}</span>;
  }
  const isPast = isClient && Date.parse(opens.at) <= Date.now();
  return isPast ? null : (
    <span>
      {`${before}Opens `}
      <OpeningDay iso={opens.at} dayFirst />
      {after}
    </span>
  );
}
