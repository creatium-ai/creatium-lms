'use client';

import { styled } from '@mui/material/styles';
import { Button, Switch } from '@open-lms/maker-ui';
import { useId, type JSX } from 'react';
import { CardTitle, PanelCard } from '../_course/panel-styles';
import { GradeExtras } from './GradeExtras';
import { LessonWeights } from './LessonWeights';
import { useGrades, type GradesProps, type GradesState } from './use-grades';

const Body = styled(PanelCard)(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.md,
  '& p': { ...theme.typography.bodySm, color: theme.maker.text.secondary, margin: 0 },
  '& [role="alert"]': { color: theme.maker.status.error.fg },
}));
const Line = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  flexWrap: 'wrap',
  gap: theme.maker.space.sm,
  '& h2': { marginInlineEnd: 'auto' },
}));

const COPY = {
  nothing: 'No lesson here brings a score yet. Assignments and SCORM, cmi5 and LTI lessons can.',
  hint: 'A higher weight counts more. Give 0 to a lesson that should not count, or that reports no percentage: the grade would wait for it.',
  nothingCounts: 'Give at least one lesson a weight above 0.',
  changesGrades: 'People already have scores here. Their grades change at once, their scores stay.',
} as const;

const OUTCOME = {
  saved: <p role="status">Grade settings saved.</p>,
  failed: <p role="alert">We couldn’t confirm the change. Try saving again.</p>,
  conflict: (
    <p role="alert">Someone else changed these settings. Reload the page to see their changes.</p>
  ),
  saving: null,
};

function SaveChanges({ state }: { state: GradesState }): JSX.Element {
  const { saving, cancel, submit, problem, saved } = state;
  return (
    <>
      {saved.hasScores && problem === null ? <p>{COPY.changesGrades}</p> : null}
      <Line>
        <Button
          type="button"
          onClick={() => void submit()}
          disabled={problem !== null}
          loading={saving}
          busyLabel="Saving…"
        >
          Save changes
        </Button>
        <Button type="button" variant="tertiary" disabled={saving} onClick={cancel}>
          Cancel
        </Button>
      </Line>
    </>
  );
}

/** Whether the course gives a grade, and what each lesson counts in it. */
export function GradeSettings(props: GradesProps): JSX.Element {
  const title = useId();
  const state = useGrades(props);
  const { saved, draft, edit, saving, changed, outcome, problem } = state;
  const nothing = saved.lessons.length === 0;
  // A course that is one thing of its own has nothing to weigh against it.
  const weighs = draft.enabled && saved.lessons.some(({ id }) => id !== props.courseId);
  return (
    <Body role="group" aria-labelledby={title}>
      <Line>
        <CardTitle id={title}>Grades</CardTitle>
        <Switch
          aria-label="Give a course grade"
          disabled={saving || (nothing && !draft.enabled)}
          checked={draft.enabled}
          onChange={(enabled) => edit({ enabled })}
        />
      </Line>
      {nothing ? <p>{COPY.nothing}</p> : null}
      {weighs ? (
        <>
          <p>{COPY.hint}</p>
          <LessonWeights state={state} />
        </>
      ) : null}
      {weighs && problem === 'nothing_counts' ? <p role="alert">{COPY.nothingCounts}</p> : null}
      <GradeExtras state={state} weighs={weighs} />
      {changed ? <SaveChanges state={state} /> : null}
      {outcome && OUTCOME[outcome]}
    </Body>
  );
}
