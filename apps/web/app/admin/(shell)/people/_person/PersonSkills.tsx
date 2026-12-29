'use client';
import type { PersonJob } from '@open-lms/contracts';
import { useState } from 'react';
import { personJob } from '../../organisation/_actions/jobs';
import { Action, LEVELS, Panel, Scale, SkillRow } from '../../organisation/_job/styles';
import { useChange } from '../../organisation/_job/useChange';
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

export function PersonSkills({ id, job }: { id: string; job: PersonJob }) {
  const [extra, setExtra] = useState<PersonJob>();
  const { busy, run, error } = useChange();
  const { skills, more } = extra ?? job;
  if (!job.title && !skills.length) {
    return null;
  }
  const load = () =>
    run(
      () => personJob(id, skills.length),
      (next) => setExtra({ ...next, skills: [...skills, ...next.skills] }),
    );
  return (
    <L.Block>
      <L.BlockTitle>Skills</L.BlockTitle>
      <Panel data-levels>
        {skills.map((skill) => (
          <Standing key={skill.skillId} skill={skill} />
        ))}
        {!skills.length && <Small>None yet</Small>}
        {more && (
          <Action variant="tertiary" loading={busy} onClick={() => void load()}>
            Show more skills
          </Action>
        )}
        {error && <Small role="alert">{error}</Small>}
      </Panel>
    </L.Block>
  );
}
