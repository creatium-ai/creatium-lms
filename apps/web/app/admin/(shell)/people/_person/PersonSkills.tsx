'use client';
import type { PersonJob } from '@open-lms/contracts';
import { useState } from 'react';
import { personJob } from '../../organisation/_actions/jobs';
import { Action, LEVELS, Panel, Scale, SkillRow } from '../../organisation/_job/styles';
import { useChange } from '../../organisation/_job/useChange';
import type { JobView } from './JobTitle';
import * as L from './layout';
import { Small } from './styles';

type Skill = PersonJob['skills'][number];
function status({ level, target }: Skill) {
  if (!level) {
    return 'Not checked yet';
  }
  if (!target) {
    return 'Level ' + level;
  }
  return level >= target ? 'On target' : 'Level ' + level + ', needs ' + target;
}

function Standing({ skill }: { skill: Skill }) {
  const { name, level, target } = skill;
  const label =
    (level ? 'Level ' + level : 'Not checked yet') + (target ? ', target ' + target : '');
  return (
    <SkillRow data-standing>
      <strong>{name}</strong>
      <Scale role="img" aria-label={label}>
        {LEVELS.map((n) => (
          <i
            key={n}
            data-filled={n <= (level ?? 0) || undefined}
            data-needed={(n > (level ?? 0) && n <= (target ?? 0)) || undefined}
          />
        ))}
      </Scale>
      <small>{status(skill)}</small>
    </SkillRow>
  );
}

async function moreSkills(id: string, job: PersonJob) {
  const next = await personJob(id, job.nextCursor ?? undefined);
  if (!next.ok) {
    return next;
  }
  if (next.data.title?.id !== job.title?.id) {
    return personJob(id);
  }
  return {
    ok: true as const,
    data: { ...next.data, skills: [...job.skills, ...next.data.skills] },
  };
}

export function usePersonSkills(id: string, initial?: JobView) {
  const [extra, setExtra] = useState<{ initial: JobView; data: PersonJob }>();
  const { busy, run, error } = useChange();
  const job = extra && extra.initial === initial ? extra.data : initial;
  const load = () => {
    if (initial && job && job !== 'error') {
      void run(
        () => moreSkills(id, job),
        (data) => setExtra({ initial, data }),
      );
    }
  };
  return { job, busy, load, error };
}

export function PersonSkills({ job, busy, load, error }: ReturnType<typeof usePersonSkills>) {
  if (!job || job === 'error' || (!job.title && !job.skills.length)) {
    return null;
  }
  const { skills, nextCursor } = job;
  return (
    <L.Block>
      <L.BlockTitle>Skills</L.BlockTitle>
      <Panel data-levels>
        {skills.map((skill) => (
          <Standing key={skill.skillId} skill={skill} />
        ))}
        {!skills.length && <Small>None yet</Small>}
        {nextCursor && (
          <Action variant="tertiary" loading={busy} onClick={load}>
            Show more skills
          </Action>
        )}
        {error && <Small role="alert">{error}</Small>}
      </Panel>
    </L.Block>
  );
}
