'use client';

import { Button, Checkbox, Dialog, Notice } from '@open-lms/maker-ui';
import type { JSX, RefObject } from 'react';
import type { CountResult } from '../_actions/assign';
import { alsoDueText } from '../_due/due-copy';
import { DueField } from '../_due/DueField';
import { dueOf } from '../_due/model';
import {
  ASSIGN_COPY as C,
  assignFailed,
  countFailed,
  countTextFor,
  giveHeading,
  type GivenFrom,
} from './assign-copy';
import { Subject, type AssignSubject } from './AssignSubject';
import * as S from './styles';
import { useAssign, type Assign, type Choice, type OnAssigned } from './useAssign';

const WORTH_RETRYING: ReadonlySet<CountResult['kind']> = new Set([
  'unreachable',
  'failed',
  'conflict',
]);

interface CountProps {
  count: CountResult | null;
  who: Choice['audience'];
  from: GivenFrom;
  onRetry: () => void;
}

/** How many people get the course. Both regions stay in the page, so the answer is read out. */
function Count({ count, who, from, onRetry }: CountProps): JSX.Element {
  const failure = count === null || count.kind === 'counted' ? null : count;
  const again =
    failure !== null && WORTH_RETRYING.has(failure.kind) ? (
      <Button size="sm" variant="secondary" onClick={onRetry}>
        {C.retry}
      </Button>
    ) : undefined;
  return (
    <>
      <div role="status">
        {count === null ? <S.Text>{C.counting}</S.Text> : null}
        {count?.kind === 'counted' ? <S.Count>{countTextFor(count, who)}</S.Count> : null}
      </div>
      <div role="alert">
        {failure === null ? null : (
          <Notice tone="warning" action={again}>
            {countFailed(failure, from)}
          </Notice>
        )}
      </div>
    </>
  );
}

/** The due date, and what it does to people who have the course already. The region stays. */
function Due({ assign: { count, due, saving } }: { assign: Assign }): JSX.Element {
  const some = count?.kind === 'counted' && count.alreadyEnrolled > 0;
  const also = some ? alsoDueText(dueOf(due.draft)) : null;
  return (
    <div>
      <DueField withDays due={due} disabled={saving} />
      <div role="status">{also === null ? null : <S.DueNote>{also}</S.DueNote>}</div>
    </div>
  );
}

function fromOf({ group }: AssignSubject, choice: Choice | null): GivenFrom {
  if (group !== undefined) {
    return 'fromGroup';
  }
  return choice?.audience.kind === 'course' ? 'afterCourse' : 'inList';
}

function Body({ assign, subject }: { assign: Assign; subject: AssignSubject }): JSX.Element {
  const { choice, count, failure, saving, choose } = assign;
  const from = fromOf(subject, choice);
  return (
    <S.Stack>
      <Subject subject={subject} assign={assign} />
      {choice?.audience.kind === 'unit' ? (
        <Checkbox
          label={C.below}
          checked={choice.includeBelow}
          disabled={saving}
          onChange={(includeBelow) => choose({ ...choice, includeBelow })}
        />
      ) : null}
      {choice === null ? null : (
        <div>
          <Count count={count} who={choice.audience} from={from} onRetry={() => choose(choice)} />
        </div>
      )}
      <Due assign={assign} />
      {failure === null ? null : (
        <Notice tone="warning" role="alert">
          {assignFailed(failure, from)}
        </Notice>
      )}
    </S.Stack>
  );
}

export type AssignDialogProps = AssignSubject & {
  onAssigned: OnAssigned;
  onClose: () => void;
  /** Left out: what had the focus before. */
  returnFocus?: RefObject<HTMLElement | null>;
};

/**
 * Asks who gets a course, or which course a group gets, and says how many people that is before
 * saving.
 */
export function AssignDialog(props: AssignDialogProps): JSX.Element {
  const { group, onAssigned, onClose, returnFocus } = props;
  const assign = useAssign(onAssigned);
  const { count, choice, saving, save, leave } = assign;
  const close = (): void => {
    leave();
    onClose();
  };
  const ready = choice !== null && count?.kind === 'counted';
  return (
    <Dialog
      open
      title={group === undefined ? C.heading : giveHeading(group.name)}
      busy={saving}
      onClose={close}
      returnFocus={returnFocus}
      actions={
        <>
          <Button variant="tertiary" disabled={saving} onClick={close}>
            {C.cancel}
          </Button>
          <Button
            loading={saving}
            busyLabel={C.saving}
            disabled={!ready}
            onClick={() => void save()}
          >
            {C.save}
          </Button>
        </>
      }
    >
      <Body assign={assign} subject={props} />
    </Dialog>
  );
}
