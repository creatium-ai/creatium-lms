import type { JobRole, Person, PersonJob } from '@open-lms/contracts';
import { useId, useState } from 'react';
import { PersonPicker } from '../../people/_pick/PersonPicker';
import { nameOfPerson } from '../../people/_pick/people-search';
import { Small } from '../../people/_person/styles';
import { assignTitle, personJob } from '../_actions/jobs';
import { ChangeDialog } from '../_parts/ChangeDialog';
import { useChange } from './useChange';

interface Props {
  job: JobRole;
  close: () => void;
  added: () => void;
}

type Title = PersonJob['title'];
type Selection = { person: Person; title?: Title | 'error' };

function useSelection() {
  const [selection, setSelection] = useState<Selection>();
  const pick = async (person: Person | null) => {
    if (!person) {
      setSelection(undefined);
      return;
    }
    const pending = { person };
    setSelection(pending);
    if (person.status === 'deactivated') {
      return;
    }
    const result = await personJob(person.id).catch(() => null);
    const title = result?.ok ? result.data.title : 'error';
    setSelection((current) => (current === pending ? { person, title } : current));
  };
  const picked = selection?.person ?? null;
  const error =
    picked?.status === 'deactivated'
      ? 'This person is deactivated and cannot receive a job title.'
      : null;
  return { selection: error ? undefined : selection, picker: { picked, onPick: pick, error } };
}

function currentTitle({ title }: Selection, job: JobRole) {
  if (title === 'error') {
    return 'Could not load the job title. Try again.';
  }
  if (title === undefined) {
    return 'Checking job title...';
  }
  if (!title) {
    return 'No job title';
  }
  if (title.id === job.id) {
    return 'Already assigned to ' + title.name;
  }
  return title.manual ? title.name : title.name + ' (Synced)';
}

function assignment(selection: Selection | undefined, job: JobRole) {
  if (!selection || selection.title === undefined || selection.title === 'error') {
    return null;
  }
  const { person, title } = selection;
  if (title && (!title.manual || title.id === job.id)) {
    return null;
  }
  const question =
    title && 'Replace ' + title.name + ' with ' + job.name + ' for ' + nameOfPerson(person) + '?';
  return { question, save: () => assignTitle(person.id, job.id, title?.id ?? null) };
}

function CurrentTitle({ selection, job }: { selection: Selection; job: JobRole }) {
  const labelId = useId();
  return (
    <Small role="status" aria-labelledby={labelId}>
      <span id={labelId}>Job title now</span> {currentTitle(selection, job)}
    </Small>
  );
}

export function AddPerson({ job, close, added }: Props) {
  const { selection, picker } = useSelection();
  const ready = assignment(selection, job);
  const [confirm, setConfirm] = useState(false);
  const change = useChange();
  const submit = () => {
    if (!ready) {
      return;
    }
    if (ready.question && !confirm) {
      setConfirm(true);
      return;
    }
    void change.run(ready.save, added);
  };
  return (
    <ChangeDialog
      title={confirm ? 'Replace job title?' : 'Add person'}
      change={change}
      notReady={!ready}
      submitLabel={confirm ? 'Replace' : 'Add'}
      onSubmit={submit}
      onClose={close}
    >
      {confirm && ready ? (
        <Small>{ready.question}</Small>
      ) : (
        <>
          <PersonPicker label="Person" checkEligibility {...picker} />
          {selection && <CurrentTitle selection={selection} job={job} />}
        </>
      )}
    </ChangeDialog>
  );
}
