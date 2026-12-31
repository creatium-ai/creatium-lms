'use client';
import type { JobDetail, JobRole } from '@open-lms/contracts';
import { Button, Notice } from '@open-lms/maker-ui';
import { useState } from 'react';
import { LeaveUnsaved } from '../../courses/_leave/LeaveQuestion';
import { BackTo } from '../../people/_person/BackTo';
import * as L from '../../people/_person/layout';
import { jobPage, saveTargets } from '../_actions/jobs';
import { JobEditor } from '../_parts/JobRoles';
import { Header, TITLES } from '../_parts/TeamTabs';
import { DeleteJob } from './DeleteJob';
import { JobPeople } from './JobPeople';
import { loadPages } from './loadPages';
import { Save, SaveRoom, Synced } from './styles';
import { Targets } from './Targets';
import { useChange } from './useChange';

type Rows = JobDetail['targets'];
function snapshot(rows: Rows) {
  return rows
    .map(({ skillId, targetLevel }) => ({ skillId, targetLevel }))
    .sort((a, b) => a.skillId.localeCompare(b.skillId));
}

function useTargets(initial: JobDetail) {
  const { id } = initial;
  const [loaded, setLoaded] = useState({ page: initial, pages: 1 });
  const limited = initial.nextTargetCursor !== null;
  const [draft, change] = useState(initial.targets);
  const rows = limited ? loaded.page.targets : draft;
  const [expected, remember] = useState(() => snapshot(initial.targets));
  const targets = limited ? expected : snapshot(rows);
  const dirty = !limited && JSON.stringify(targets) !== JSON.stringify(expected);
  const { busy, error, run } = useChange();
  const save = () =>
    run(
      () => saveTargets(id, { expected, targets }),
      () => remember(targets),
    );

  const read = (targetCursor?: string) =>
    targetCursor ? jobPage(id, { targetCursor }) : jobPage(id);
  const more = loaded.page.nextTargetCursor
    ? () => run(() => loadPages('targets', read, loaded), setLoaded)
    : null;
  return { rows, change, busy, dirty, error, save, limited, more };
}
type Draft = ReturnType<typeof useTargets>;
interface HeadingProps {
  job: JobRole;
  draft: Draft;
  setJob: (value: JobRole) => void;
  found: (now: JobDetail) => void;
}
function jobName(job: JobRole) {
  return job.manual ? (
    job.name
  ) : (
    <>
      {job.name} <Synced>Synced</Synced>
    </>
  );
}
function Heading({ job, draft, setJob, found }: HeadingProps) {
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
      {job.manual && <DeleteJob job={job} found={found} />}
    </>
  );
  return (
    <>
      <Header
        title={jobName(job)}
        breadcrumbs={<BackTo label="Job titles" href={TITLES} />}
        actions={actions}
      />

      {open && <JobEditor job={job} close={() => show(false)} saved={saved} />}
    </>
  );
}
export function JobScreen({ initial }: { initial: JobDetail }) {
  const [job, setJob] = useState<JobRole>(initial);
  // Read again when a delete found people the page did not show yet.
  const [seen, see] = useState({ page: initial, reads: 0 });
  const found = (page: JobDetail) => see(({ reads }) => ({ page, reads: reads + 1 }));
  const draft = useTargets(initial);
  const { busy, dirty, error } = draft;
  return (
    <L.Page>
      <Heading {...{ job, setJob, draft, found }} />
      {(dirty || draft.limited) && error && (
        <Notice role="alert" tone="warning">
          {error}
        </Notice>
      )}
      <L.Columns>
        <Targets {...draft} />
        <JobPeople key={seen.reads} initial={{ ...seen.page, name: job.name }} />
      </L.Columns>
      {dirty && <SaveRoom aria-hidden />}
      {dirty && <LeaveUnsaved isSaving={busy} />}
    </L.Page>
  );
}
