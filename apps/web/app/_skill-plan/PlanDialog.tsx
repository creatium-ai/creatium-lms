'use client';

import type { SkillPlan } from '@open-lms/contracts';
import { Button, Dialog, Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { agreeText, entryText, evidenceText, PLAN, planText } from './copy';
import { canAgree, isOpen, type Side } from './model';
import { NoteForm, TargetForm } from './PlanForms';
import { Entries, Heading, Line, Parts, Quiet, Row } from './styles';
import { usePlan, type PlanState, type SendStep } from './use-plan';

const DAY = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium' });

interface ViewProps {
  plan: SkillPlan;
  side: Side;
}

/** Every step so far, the newest first. */
function History({ plan, side }: ViewProps): JSX.Element {
  return (
    <>
      <Heading>{PLAN.history}</Heading>
      <Entries aria-label={PLAN.history}>
        {plan.entries.map((entry) => (
          <li key={entry.number}>
            <Line>{entryText(entry, side)}</Line>
            {entry.note === null ? null : <Line>{entry.note}</Line>}
            {entry.step === 'note' ? <Quiet>{evidenceText(entry)}</Quiet> : null}
            <Quiet>{DAY.format(new Date(entry.at))}</Quiet>
          </li>
        ))}
      </Entries>
      {plan.more ? <Quiet>{PLAN.more}</Quiet> : null}
    </>
  );
}

function Actions({ plan, side, state }: ViewProps & { state: PlanState }): JSX.Element {
  const { busy, show, take } = state;
  return (
    <Row>
      {canAgree(plan, side) ? (
        <Button disabled={busy} onClick={() => take({ step: 'agree' })}>
          {agreeText(plan)}
        </Button>
      ) : null}
      <Button variant="secondary" disabled={busy} onClick={() => show('note')}>
        {PLAN.addNote}
      </Button>
      <Button variant="tertiary" disabled={busy} onClick={() => show('target')}>
        {PLAN.change}
      </Button>
      {side === 'reviewer' ? (
        <Button variant="tertiary" disabled={busy} onClick={() => take({ step: 'end' })}>
          {PLAN.end}
        </Button>
      ) : null}
    </Row>
  );
}

/** What can be done now: a form that is open, or the buttons that open one. */
function Steps({ state, side }: { state: PlanState; side: Side }): JSX.Element {
  const { plan, form, busy, show, take } = state;
  if (!isOpen(plan)) {
    return <TargetForm busy={busy} take={take} />;
  }
  const cancel = (): void => show(null);
  if (form === 'note') {
    return <NoteForm {...{ busy, take, cancel, side }} />;
  }
  return form === 'target' ? (
    <TargetForm {...{ busy, take, cancel }} />
  ) : (
    <Actions {...{ plan, side, state }} />
  );
}

export interface PlanDialogProps {
  skill: string;
  side: Side;
  /** Null: there is none yet. */
  initial: SkillPlan | null;
  /** False for somebody who only reads it. */
  canChange: boolean;
  send: SendStep;
  /** Told when it closes whether the plan is another one now. */
  onClose: (changed: boolean) => void;
}

/** One skill plan: where it stands, the next step and its history. It never changes a level. */
export function PlanDialog(props: PlanDialogProps): JSX.Element {
  const { skill, side, initial, canChange, send, onClose } = props;
  const state = usePlan(initial, send);
  const { plan, problem, busy } = state;
  const close = (): void => onClose(plan !== initial);
  return (
    <Dialog
      open
      size="form"
      title={skill}
      description={plan ? planText(plan, canChange ? side : null) : PLAN.none}
      busy={busy}
      onClose={close}
      actions={
        <Button variant="secondary" disabled={busy} onClick={close}>
          {PLAN.close}
        </Button>
      }
    >
      <Parts>
        {problem ? (
          <Notice tone="warning" role="alert">
            {problem}
          </Notice>
        ) : null}
        {canChange ? <Steps state={state} side={side} /> : null}
        {plan ? <History plan={plan} side={side} /> : null}
      </Parts>
    </Dialog>
  );
}
