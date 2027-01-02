'use client';

import { Button } from '@open-lms/maker-ui';
import { useId, useState, type JSX } from 'react';
import * as L from './layout';
import type { SkillEvidenceView } from './skill-evidence';
import { GroupItem, PlainList, Small, Stack, Title } from './styles';

const TITLE = 'Courses finished for skills';
const PROBLEM = 'The courses finished for skills could not be loaded. Reload to try again.';
const MORE = 'Only the newest are shown.';
const FIRST = 5;

// The day that was chosen or reached, the same one wherever it is read.
const DAY = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });

function Finished({ courses, more }: Extract<SkillEvidenceView, { kind: 'finished' }>) {
  const [all, setAll] = useState(false);
  const shown = all ? courses : courses.slice(0, FIRST);
  const isCut = shown.length < courses.length;
  return (
    <Stack>
      <PlainList aria-label={TITLE}>
        {shown.map(({ id, title, completedOn, skills }) => (
          <GroupItem key={id}>
            <Title>{title}</Title>
            <Small>
              {skills.map(({ name }) => name).join(', ')} • {DAY.format(new Date(completedOn))}
            </Small>
          </GroupItem>
        ))}
      </PlainList>
      {isCut ? (
        <Button variant="tertiary" onClick={() => setAll(true)}>
          Show all
        </Button>
      ) : null}
      {more && !isCut ? <Small>{MORE}</Small> : null}
    </Stack>
  );
}

/** What the person finished for a skill, beside their levels. It changes none of them. */
export function SkillEvidence({ view }: { view: SkillEvidenceView }): JSX.Element {
  const title = useId();
  return (
    <L.Block aria-labelledby={title}>
      <L.BlockTitle id={title}>{TITLE}</L.BlockTitle>
      {view.kind === 'finished' ? <Finished {...view} /> : <Small role="status">{PROBLEM}</Small>}
    </L.Block>
  );
}
