'use client';

import { Button, Checkbox, Dialog, Notice } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX, type RefObject } from 'react';
import type { CountResult } from '../_actions/assign';
import { dueOf } from '../_due/model';
import { isRefused, type GivenFrom } from './already-copy';
import {
  ASSIGN_COPY as C,
  assignFailed,
  countFailed,
  countTextFor,
  giveHeading,
} from './assign-copy';
import { AssignDue } from './AssignDue';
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
        {count?.kind === 'counted' ? <S.Count>{countTextFor(count, who, from)}</S.Count> : null}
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
      <AssignDue assign={assign} from={from} />
      {failure === null ? null : (
        <Notice tone="warning" role="alert">
          {assignFailed(failure, from)}
        </Notice>
      )}
    </S.Stack>
  );
}

/** Not while counting, and not what the API would refuse. Whether it really saves, the API says. */
function canSave({ count, due }: Assign): boolean {
  if (count?.kind !== 'counted') {
    return false;
  }
  return count.assigned === undefined || !isRefused(count.assigned.due, dueOf(due.draft));
}

function ReviewDone({ onClose }: { onClose: () => void }): JSX.Element {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => button.current?.focus(), []);
  return (
    <Button ref={button} onClick={onClose}>
      {C.done}
    </Button>
  );
}

function Actions({ assign, onClose }: { assign: Assign; onClose: () => void }): JSX.Element {
  const { choice, failure, saving, save } = assign;
  if (failure?.kind === 'unconfirmed') {
    return <ReviewDone onClose={onClose} />;
  }
  return (
    <>
      <Button variant="tertiary" disabled={saving} onClick={onClose}>
        {C.cancel}
      </Button>
      <Button
        loading={saving}
        busyLabel={C.saving}
        disabled={choice === null || !canSave(assign)}
        onClick={() => void save()}
      >
        {C.save}
      </Button>
    </>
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
  const { choice, failure, saving } = assign;
  const review = failure?.kind === 'unconfirmed';
  return (
    <Dialog
      open
      title={group === undefined ? C.heading : giveHeading(group.name)}
      busy={saving}
      onClose={onClose}
      returnFocus={returnFocus}
      actions={<Actions assign={assign} onClose={onClose} />}
    >
      {review ? (
        <Notice tone="warning" role="alert">
          {assignFailed(failure, fromOf(props, choice))}
        </Notice>
      ) : (
        <Body assign={assign} subject={props} />
      )}
    </Dialog>
  );
}
