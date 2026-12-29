'use client';
import type { JobDetail, JobRole } from '@open-lms/contracts';
import { Button, Notice } from '@open-lms/maker-ui';
import { useState } from 'react';
import { BackTo } from '../../people/_person/BackTo';
import * as L from '../../people/_person/layout';
import { saveTargets } from '../_actions/jobs';
import { JobEditor } from '../_parts/JobRoles';
import { Header, TITLES } from '../_parts/TeamTabs';
import { JobPeople } from './JobPeople';
import { Save, SaveRoom } from './styles';
import { Targets } from './Targets';
import { useChange } from './useChange';

type Rows = JobDetail['targets'];
function snapshot(rows: Rows) {
  return rows
    .map(({ skillId, targetLevel }) => ({ skillId, targetLevel }))
    .sort((a, b) => a.skillId.localeCompare(b.skillId));
}

function useTargets(id: string, initial: Rows) {
  const [rows, change] = useState(initial);
  const [expected, remember] = useState(() => snapshot(initial));
  const targets = snapshot(rows);
  const dirty = JSON.stringify(targets) !== JSON.stringify(expected);
  const { busy, error, run } = useChange();
  const save = () =>
    run(
      () => saveTargets(id, { expected, targets }),
      () => remember(targets),
    );

  return { rows, change, busy, dirty, error, save };
}
type Draft = ReturnType<typeof useTargets>;
function Heading({ initial, draft }: { initial: JobRole; draft: Draft }) {
  const [job, setJob] = useState<JobRole>(initial);
  const [open, show] = useState(false);
  const { busy, dirty, save } = draft;
  const saved = (value: JobRole) => {
    setJob(value);
    show(false);
  };
  const actions = (
    <>
      {job.manual && (
        <Button variant="secondary" onClick={() => show(true)}>
          Rename
        </Button>
      )}
      {dirty && (
        <Save loading={busy} onClick={() => void save()}>
          Save changes
        </Save>
      )}
    </>
  );
  return (
    <>
      <Header
        title={job.name}
        breadcrumbs={<BackTo label="Job titles" href={TITLES} />}
        actions={actions}
      />

      {open && <JobEditor job={job} close={() => show(false)} saved={saved} />}
    </>
  );
}
export function JobScreen({ initial }: { initial: JobDetail }) {
  const draft = useTargets(initial.id, initial.targets);
  const { dirty, error } = draft;
  return (
    <L.Page>
      <Heading initial={initial} draft={draft} />
      {dirty && error && (
        <Notice role="alert" tone="warning">
          {error}
        </Notice>
      )}
      <L.Columns>
        <Targets {...draft} />
        <JobPeople initial={initial} />
      </L.Columns>
      {dirty && <SaveRoom aria-hidden />}
    </L.Page>
  );
}
