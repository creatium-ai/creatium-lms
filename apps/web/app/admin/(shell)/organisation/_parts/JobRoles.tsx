'use client';

import { ORG_UNIT_NAME_MAX, OrgUnitName, type JobRole } from '@open-lms/contracts';
import { TextField } from '@open-lms/maker-ui';
import { useRef, useState, type JSX } from 'react';
import type { ApiFailure } from '../../../../_api/admin-call';
import { saveJobRoleAction } from '../_actions/actions';
import { ChangeDialog } from './ChangeDialog';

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

export function JobEditor(props: EditorProps): JSX.Element {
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
