'use client';

import type { PersonSkillPlans, SkillPlan } from '@open-lms/contracts';
import { Button, SearchSelect } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { useId, useState, type JSX } from 'react';
import { planText } from '../../../../_skill-plan/copy';
import { PlanDialog } from '../../../../_skill-plan/PlanDialog';
import { refreshAfterChange, unlessOld } from '../../../../_update/old-page';
import * as L from './layout';
import { readPlan, stepInPlanOf } from './skill-plan-actions';
import type { SkillPlansView } from './skill-plans';
import { GroupItem, PlainList, Small, Stack, Title } from './styles';

const TITLE = 'Skill plans';
const PROBLEM = 'The skill plans could not be loaded. Reload to try again.';
const UNREAD = 'This plan could not be opened. Try again.';

type Skill = PersonSkillPlans['skills'][number];
interface Opened {
  skill: Skill;
  plan: SkillPlan | null;
}

/** The plan that is open. Its history is read once somebody asks for it. */
function useOpened(personId: string) {
  const router = useRouter();
  const [opened, setOpened] = useState<Opened | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const open = async (skill: Skill): Promise<void> => {
    setBusy(true);
    setFailed(false);
    const read = readPlan(personId, skill.id).then((plan) => ({ plan }));
    const answer = await unlessOld(read, { plan: undefined });
    setBusy(false);
    if (answer === null) {
      return;
    }
    const { plan } = answer;
    setFailed(plan === undefined);
    if (plan !== undefined) {
      setOpened({ skill, plan });
    }
  };
  const close = (changed: boolean): void => {
    setOpened(null);
    if (changed) {
      refreshAfterChange(router);
    }
  };
  return { opened, busy, failed, open: (skill: Skill) => void open(skill), close };
}

/** The skills of the person without a plan. Choosing one opens an empty plan. */
function NewPlan({
  skills,
  disabled,
  open,
}: {
  skills: readonly Skill[];
  disabled: boolean;
  open: (skill: Skill) => void;
}): JSX.Element {
  return (
    <SearchSelect
      label="New plan"
      placeholder="Choose a skill"
      searchLabel="Search skills"
      value={null}
      options={skills.map(({ id, name }) => ({ value: id, label: name }))}
      disabled={disabled}
      onChange={(id) => {
        const skill = skills.find((one) => one.id === id);
        if (skill) {
          open(skill);
        }
      }}
    />
  );
}

interface PlansProps extends PersonSkillPlans {
  personId: string;
}

function Plans({ personId, plans, skills, canChange }: PlansProps): JSX.Element {
  const { opened, busy, failed, open, close } = useOpened(personId);
  return (
    <Stack>
      {plans.length === 0 ? null : (
        <PlainList aria-label={TITLE}>
          {plans.map((plan) => (
            <GroupItem key={plan.skill.id}>
              <Title>{plan.skill.name}</Title>
              <Small>{planText(plan, canChange ? 'reviewer' : null)}</Small>
              <Button
                variant="tertiary"
                size="sm"
                disabled={busy}
                aria-label={`Open the plan for ${plan.skill.name}`}
                onClick={() => open(plan.skill)}
              >
                Open
              </Button>
            </GroupItem>
          ))}
        </PlainList>
      )}
      {canChange && skills.length > 0 ? (
        <NewPlan skills={skills} disabled={busy} open={open} />
      ) : null}
      {failed ? <Small role="alert">{UNREAD}</Small> : null}
      {opened ? (
        <PlanDialog
          skill={opened.skill.name}
          side="reviewer"
          initial={opened.plan}
          canChange={canChange}
          send={(step) => stepInPlanOf(personId, opened.skill.id, step)}
          onClose={close}
        />
      ) : null}
    </Stack>
  );
}

/** What the person wants to reach in a skill, as agreed with who reviews them. */
export function SkillPlans({
  personId,
  view,
}: {
  personId: string;
  /** Without one nothing is shown. */
  view?: SkillPlansView | null;
}): JSX.Element | null {
  const title = useId();
  if (!view) {
    return null;
  }
  return (
    <L.Block aria-labelledby={title}>
      <L.BlockTitle id={title}>{TITLE}</L.BlockTitle>
      {view.kind === 'plans' ? (
        <Plans personId={personId} {...view} />
      ) : (
        <Small role="status">{PROBLEM}</Small>
      )}
    </L.Block>
  );
}
