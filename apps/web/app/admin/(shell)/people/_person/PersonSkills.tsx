'use client';
import type { PersonJob } from '@open-lms/contracts';
import { useState } from 'react';
import { personJob } from '../../organisation/_actions/jobs';
import { loadPages, type Loaded } from '../../organisation/_job/loadPages';
import { Action, LEVELS, Panel, Scale, SkillRow } from '../../organisation/_job/styles';
import { useChange } from '../../organisation/_job/useChange';
import { useNextFocus } from '../../organisation/_job/useNextFocus';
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
  return 'Level ' + level + (level >= target ? ', on target' : ', needs ' + target);
}

function Standing({ skill }: { skill: Skill }) {
  const { name, level, target } = skill;
  const label =
    (level ? 'Level ' + level : 'Not checked yet') + (target ? ', target ' + target : '');
  return (
    <SkillRow data-standing data-more-row tabIndex={-1}>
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

export function usePersonSkills(id: string, initial?: JobView) {
  const [extra, setExtra] = useState<{ initial: JobView; data: Loaded<PersonJob> }>();
  const { busy, run, error } = useChange();
  const current = extra && extra.initial === initial ? extra.data : undefined;
  const job = current?.page ?? initial;
  const read = (cursor?: string) => (cursor ? personJob(id, cursor) : personJob(id));
  const load = () => {
    if (initial && job && job !== 'error') {
      void run(
        () => loadPages('skills', read, current ?? { page: job, pages: 1 }),
        (data) => setExtra({ initial, data }),
      );
    }
  };
  return { job, busy, load, error };
}

export function PersonSkills({ job, busy, load, error }: ReturnType<typeof usePersonSkills>) {
  const { list, remember } = useNextFocus(job && job !== 'error' ? job.skills.length : 0);
  if (!job || job === 'error' || (!job.title && !job.skills.length)) {
    return null;
  }
  const { skills, nextCursor } = job;
  const more = () => {
    remember();
    load();
  };
  return (
    <L.Block>
      <L.BlockTitle>Skills</L.BlockTitle>
      <Panel data-levels ref={list}>
        {skills.map((skill) => (
          <Standing key={skill.skillId} skill={skill} />
        ))}
        {!skills.length && <Small>None yet</Small>}
        {nextCursor && (
          <Action variant="tertiary" loading={busy} onClick={more}>
            Show more skills
          </Action>
        )}
        {error && <Small role="alert">{error}</Small>}
      </Panel>
    </L.Block>
  );
}
