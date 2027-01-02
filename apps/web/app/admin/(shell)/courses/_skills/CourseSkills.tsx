'use client';

import { styled } from '@mui/material/styles';
import type { CourseSkillsEdit } from '@open-lms/contracts';
import { Button } from '@open-lms/maker-ui';
import { useId, useState, type JSX } from 'react';
import { CardTitle, PanelCard } from '../_course/panel-styles';
import { SkillPicker, type SkillChoice } from '../_form/SkillPicker';
import type { SkillsSaved } from './actions';

const Body = styled(PanelCard)(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.md,
  '& > p': { ...theme.typography.bodySm, color: theme.maker.text.secondary, margin: 0 },
  '& > [role="alert"]': { color: theme.maker.status.error.fg },
}));

const Buttons = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  gap: theme.maker.space.sm,
}));

interface Props {
  courseId: string;
  /** Every skill of the company. */
  skills: readonly SkillChoice[];
  initial: string[];
  save: (courseId: string, change: CourseSkillsEdit) => Promise<SkillsSaved>;
}

type Outcome = 'saving' | SkillsSaved['kind'] | null;

const same = (left: readonly string[], right: readonly string[]): boolean =>
  left.length === right.length && left.every((id) => right.includes(id));

function useCourseSkills({ courseId, initial, save }: Props) {
  const [saved, setSaved] = useState(initial);
  const [chosen, setChosen] = useState(initial);
  const [outcome, setOutcome] = useState<Outcome>(null);
  const edit = (skillIds: string[]) => {
    setOutcome(null);
    setChosen(skillIds);
  };
  const submit = async () => {
    setOutcome('saving');
    const result = await save(courseId, { skillIds: chosen, was: saved }).catch(
      (): SkillsSaved => ({ kind: 'failed' }),
    );
    if (result.kind === 'saved') {
      setSaved(result.skillIds);
      setChosen(result.skillIds);
    }
    setOutcome(result.kind);
  };
  const cancel = () => edit(saved);
  return { chosen, outcome, edit, submit, cancel, changed: !same(saved, chosen) };
}

function Feedback({ outcome }: { outcome: Outcome }): JSX.Element | null {
  switch (outcome) {
    case 'conflict':
      return (
        <p role="alert">Someone else changed these skills. Reload the page to see their changes.</p>
      );
    case 'failed':
      return <p role="alert">We couldn’t confirm the change. Try saving again.</p>;
    case 'saved':
      return <p role="status">Skills saved.</p>;
    default:
      return null;
  }
}

/** In place of the skills, when they could not be read. */
export function SkillsFailed(): JSX.Element {
  const title = useId();
  return (
    <Body role="group" aria-labelledby={title}>
      <CardTitle id={title}>Skills</CardTitle>
      <p role="status">The skills could not be loaded. Reload to try again.</p>
    </Body>
  );
}

/** The skills a course supports. Finishing it is shown beside them, and never sets a level. */
export function CourseSkills(props: Props): JSX.Element {
  const title = useId();
  const { chosen, outcome, edit, submit, cancel, changed } = useCourseSkills(props);
  const saving = outcome === 'saving';
  return (
    <Body role="group" aria-labelledby={title}>
      <CardTitle id={title}>Skills</CardTitle>
      <SkillPicker
        label="Skills it supports"
        hint="Shown with the skill once someone finishes this course. It doesn’t change their level."
        skills={props.skills}
        skillIds={chosen}
        disabled={saving}
        onChange={edit}
      />
      {changed ? (
        <Buttons>
          <Button type="button" loading={saving} busyLabel="Saving…" onClick={() => void submit()}>
            Save changes
          </Button>
          <Button type="button" variant="tertiary" disabled={saving} onClick={cancel}>
            Cancel
          </Button>
        </Buttons>
      ) : null}
      <Feedback outcome={outcome} />
    </Body>
  );
}
