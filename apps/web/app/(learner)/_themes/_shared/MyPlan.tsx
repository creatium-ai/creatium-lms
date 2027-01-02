'use client';

import type { SkillPlan } from '@open-lms/contracts';
import { useRouter } from 'next/navigation';
import { useState, type JSX } from 'react';
import { PlanDialog } from '../../../_skill-plan/PlanDialog';
import { refreshAfterChange } from '../../../_update/old-page';
import { stepInPlan } from '../../skills/[skillId]/actions';

interface MyPlanProps {
  skill: { id: string; title: string };
  /** Null: there is none yet. */
  plan: SkillPlan | null;
  /** The quiet button of the theme. */
  className: string;
}

/** Opens the person's plan for one skill. */
export function MyPlan({ skill, plan, className }: MyPlanProps): JSX.Element {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const close = (changed: boolean): void => {
    setOpen(false);
    if (changed) {
      refreshAfterChange(router);
    }
  };
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        {plan === null ? 'Make a plan' : 'Your plan'}
      </button>
      {open ? (
        <PlanDialog
          skill={skill.title}
          side="learner"
          initial={plan}
          canChange
          send={(step) => stepInPlan(skill.id, step)}
          onClose={close}
        />
      ) : null}
    </>
  );
}
