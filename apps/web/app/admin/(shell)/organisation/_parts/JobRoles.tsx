'use client';

import { ORG_UNIT_NAME_MAX, OrgUnitName, type JobRole } from '@open-lms/contracts';
import { Button, EmptyState, RowList, TextField } from '@open-lms/maker-ui';
import { useRef, useState, type JSX } from 'react';
import type { ApiFailure } from '../../../../_api/admin-call';
import { notYetIn } from '../../../../_ui/not-yet-in';
import { saveJobRoleAction } from '../_actions/actions';
import { usePages } from '../_data/usePages';
import { Quiet, Typed } from '../_tree/styles';
import { LineCard, Row } from '../_unit/styles';
import { ChangeDialog } from './ChangeDialog';
import { Fold } from './Fold';
import { ListEnd } from './ListEnd';

interface EditorProps {
  job: JobRole | null;
  close: () => void;
  saved: (job: JobRole) => void;
}

const UNKNOWN = 'We could not confirm the change. Reopen Job titles to check.';

function problem(result: ApiFailure): string {
  if (result.kind === 'conflict') {
    const paths = result.paths ?? [];
    if (paths.includes('body.expectedName')) {
      return 'Someone renamed this job title. Reopen Job titles to see the latest name.';
    }
    if (paths.includes('body.name')) {
      return 'That job title already exists.';
    }
  }
  if (result.kind === 'forbidden' || result.kind === 'signed_out') {
    return 'You no longer have access. Refresh the page.';
  }
  if (result.kind === 'not_found' || result.kind === 'conflict') {
    return 'This job title can no longer be edited. Reopen Job titles to refresh the list.';
  }
  return UNKNOWN;
}

function useEditor({ job, close, saved }: EditorProps) {
  const [name, setName] = useState(job?.name ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const submit = async (): Promise<void> => {
    if (busy) {
      return;
    }
    if (!OrgUnitName.safeParse(name).success) {
      setError('Enter a job title on one line.');
      field.current?.focus();
      return;
    }
    if (name.trim() === job?.name) {
      close();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await saveJobRoleAction(
        job ? { name, id: job.id, expectedName: job.name } : { name },
      );
      if (result.ok) {
        saved(result.data);
      } else {
        setError(problem(result));
      }
    } catch {
      setError(UNKNOWN);
    } finally {
      setBusy(false);
    }
  };

  return { busy, error, field, name, setName, setError, submit };
}

function JobEditor(props: EditorProps): JSX.Element {
  const { job, close } = props;
  const { busy, error, field, name, setName, setError, submit } = useEditor(props);
  return (
    <ChangeDialog
      title={job ? 'Rename job title' : 'Add job title'}
      submitLabel={job ? 'Save name' : 'Add'}
      change={{ busy, error }}
      onSubmit={() => void submit()}
      onClose={close}
    >
      <TextField
        ref={field}
        label="Job title"
        value={name}
        maxLength={ORG_UNIT_NAME_MAX}
        readOnly={busy}
        onChange={(event) => {
          setName(event.target.value);
          setError(null);
        }}
      />
    </ChangeDialog>
  );
}

function ListState({ status }: { status: string }): JSX.Element | null {
  if (status === 'loading') {
    return <Quiet role="status">Loading job titles</Quiet>;
  }
  return status === 'loaded' ? <EmptyState title="No job titles yet" /> : null;
}

function TitleRows({
  items,
  edit,
  list,
}: {
  items: readonly JobRole[];
  edit: (item: JobRole) => void;
  list: React.RefObject<HTMLUListElement | null>;
}): JSX.Element {
  return (
    <RowList
      ref={list}
      aria-label="Job titles"
      items={items.map((job) => ({
        key: job.id,
        title: job.name,
        value: job.manual ? 'Rename' : 'Synced',
        onClick: job.manual ? () => edit(job) : undefined,
      }))}
    />
  );
}

function Titles(): JSX.Element {
  const pages = usePages<JobRole>({ view: 'jobs' });
  const list = useRef<HTMLUListElement>(null);
  const [editing, setEditing] = useState<JobRole | null>();
  const [message, setMessage] = useState('');
  // Keep saved rows in view without losing the current cursor or repeating them on later pages.
  const [recent, setRecent] = useState<JobRole[]>([]);
  const items = [...recent, ...notYetIn(recent, pages.items, (job) => job.id)];
  const close = (): void => setEditing(undefined);
  const saved = (job: JobRole): void => {
    setMessage(editing ? `Renamed to ${job.name}.` : `Added ${job.name}.`);
    close();
    setRecent((rows) => [job, ...rows.filter((row) => row.id !== job.id)]);
  };
  return (
    <>
      <Row>
        <Button variant="secondary" size="sm" onClick={() => setEditing(null)}>
          Add job title
        </Button>
        <Quiet>Job titles do not change access.</Quiet>
      </Row>
      {message && (
        <Typed role="status">
          <Quiet>{message}</Quiet>
        </Typed>
      )}
      {items.length === 0 && <ListState status={pages.status} />}
      <TitleRows list={list} items={items} edit={setEditing} />
      <ListEnd pages={{ ...pages, items }} moreLabel="Show more job titles" list={list} />
      {editing !== undefined && <JobEditor job={editing} close={close} saved={saved} />}
    </>
  );
}

export function JobRoles(): JSX.Element {
  return (
    <LineCard>
      <Fold title="Job titles" lazy>
        <Titles />
      </Fold>
    </LineCard>
  );
}
