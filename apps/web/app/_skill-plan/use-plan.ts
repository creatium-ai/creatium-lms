import type { SkillPlan } from '@open-lms/contracts';
import { useState } from 'react';
import { unlessOld } from '../_update/old-page';
import { PLAN } from './copy';
import { isOpen, type PlanAnswer, type Step } from './model';

/** The form that is open. */
type PlanForm = 'target' | 'note' | null;

export type SendStep = (step: Step & { revision: number }) => Promise<PlanAnswer>;

const formFor = (plan: SkillPlan | null): PlanForm => (isOpen(plan) ? null : 'target');

/** One plan in a dialog: each step is made from the plan that is on screen. */
export function usePlan(initial: SkillPlan | null, send: SendStep) {
  const [plan, setPlan] = useState(initial);
  const [form, setForm] = useState<PlanForm>(formFor(initial));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const show = (next: PlanForm): void => {
    setProblem(null);
    setForm(next);
  };
  const take = async (step: Step): Promise<void> => {
    setBusy(true);
    setProblem(null);
    const sent = send({ ...step, revision: plan?.revision ?? 0 });
    const answer = await unlessOld<PlanAnswer>(sent, { kind: 'failed' });
    setBusy(false);
    if (answer === null) {
      return;
    }
    if (answer.kind === 'failed') {
      setProblem(PLAN.failed);
      return;
    }
    setPlan(answer.plan);
    if (answer.kind === 'changed') {
      // What was typed stays, to be sent again or thrown away.
      setProblem(PLAN.changed);
      return;
    }
    setForm(formFor(answer.plan));
  };
  return { plan, form, busy, problem, show, take: (step: Step) => void take(step) };
}
export type PlanState = ReturnType<typeof usePlan>;
