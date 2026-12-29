import { styled } from '@mui/material/styles';
import type { JobDetail, Person } from '@open-lms/contracts';
import { Avatar } from '@open-lms/maker-ui';
import { useState } from 'react';
import { PersonPicker } from '../../people/_pick/PersonPicker';
import * as L from '../../people/_person/layout';
import { assignTitle, jobPage } from '../_actions/jobs';
import { peopleText } from '../_parts/Catalog';
import { ChangeDialog } from '../_parts/ChangeDialog';
import { Action, Member } from './styles';
import { useChange } from './useChange';

const Members = styled(L.SideBlock)({ gap: 0, '& > div:first-of-type': { marginTop: -8 } });
interface PickerProps {
  id: string;
  close: () => void;
  added: () => void;
}
function AddPerson({ id, close, added }: PickerProps) {
  const [person, pick] = useState<Person | null>(null);
  const change = useChange();
  const submit = () => person && void change.run(() => assignTitle(person.id, id), added);
  return (
    <ChangeDialog
      title="Add person"
      change={change}
      notReady={!person}
      submitLabel="Add"
      onSubmit={submit}
      onClose={close}
    >
      <PersonPicker label="Person" picked={person} onPick={pick} />
    </ChangeDialog>
  );
}

function useMembers(initial: JobDetail) {
  const [job, setJob] = useState(initial);
  const [all, expand] = useState(false);

  const { run, busy, error } = useChange();
  const { people, id } = job;
  const load = (offset: number) =>
    run(
      () => jobPage(id, offset),
      (data) => setJob({ ...data, people: offset ? [...people, ...data.people] : data.people }),
    );
  const shown = all ? people : people.slice(0, 4);
  const more = () => (all ? void load(people.length) : expand(true));
  return { job, shown, more, all, busy, error, reload: () => void load(0) };
}
export function JobPeople({ initial }: { initial: JobDetail }) {
  const { job, shown, more, all, busy, error, reload } = useMembers(initial);
  const [open, show] = useState(false);
  const { id, peopleCount } = job;
  const added = () => {
    show(false);
    reload();
  };
  return (
    <L.Side>
      <Members>
        <L.BlockHead>
          <L.SideTitle>{peopleText(peopleCount)}</L.SideTitle>
          {job.manual && (
            <Action variant="tertiary" disabled={busy} onClick={() => show(true)}>
              Add
            </Action>
          )}
        </L.BlockHead>
        {shown.map((person) => (
          <Member key={person.id}>
            <Avatar name={person.name} />
            {person.name}
          </Member>
        ))}
        {shown.length < peopleCount && (
          <Action variant="tertiary" loading={busy} onClick={more}>
            {all ? 'Show more' : 'Show everyone'}
          </Action>
        )}
        {error && <span role="alert">{error}</span>}
        {open && <AddPerson id={id} close={() => show(false)} added={added} />}
      </Members>
    </L.Side>
  );
}
