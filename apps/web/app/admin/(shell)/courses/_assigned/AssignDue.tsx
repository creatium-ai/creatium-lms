'use client';

import type { DueDate } from '@open-lms/contracts';
import { Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { CountResult } from '../_actions/assign';
import { alsoDueText } from '../_due/due-copy';
import { DueField } from '../_due/DueField';
import { dueOf } from '../_due/model';
import { againNote, isRefused, type GivenFrom } from './already-copy';
import * as S from './styles';
import type { Assign } from './useAssign';

interface MeaningProps {
  count: CountResult | null;
  chosen: DueDate | null;
  from: GivenFrom;
}

/** What the due date does to people who have the course already, or why it is not saved. */
function Meaning({ count, chosen, from }: MeaningProps): JSX.Element | null {
  if (count?.kind !== 'counted') {
    return null;
  }
  if (count.assigned === undefined) {
    const also = count.alreadyEnrolled > 0 ? alsoDueText(chosen) : null;
    return also === null ? null : <S.DueNote>{also}</S.DueNote>;
  }
  const { due: there } = count.assigned;
  const note = againNote({ there, chosen, from });
  return isRefused(there, chosen) ? (
    <S.DueRefused>
      <Notice tone="warning">{note}</Notice>
    </S.DueRefused>
  ) : (
    <S.DueNote>{note}</S.DueNote>
  );
}

/** The due date, and what it means. The region stays in the page, so the text is read out. */
export function AssignDue({ assign, from }: { assign: Assign; from: GivenFrom }): JSX.Element {
  const { count, due, saving } = assign;
  return (
    <div>
      <DueField withDays due={due} disabled={saving} />
      <div role="status">
        <Meaning count={count} chosen={dueOf(due.draft)} from={from} />
      </div>
    </div>
  );
}
