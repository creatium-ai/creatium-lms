import { styled } from '@mui/material/styles';
import type { JobDetail } from '@open-lms/contracts';
import { Avatar } from '@open-lms/maker-ui';
import { useState } from 'react';
import * as L from '../../people/_person/layout';
import { jobPage } from '../_actions/jobs';
import { peopleText } from '../_parts/Catalog';
import { AddPerson } from './AddPerson';
import { Action, Member } from './styles';
import { useChange } from './useChange';

const Members = styled(L.SideBlock)({ gap: 0 });
const PeopleHead = styled(L.BlockHead)({ minHeight: 44 });

function useMembers(initial: JobDetail) {
  const [job, setJob] = useState(initial);
  const [all, expand] = useState(false);

  const { run, busy, error } = useChange();
  const { people, id, nextCursor } = job;
  const load = (cursor?: string) =>
    run(
      () => jobPage(id, { cursor }),
      (data) => setJob({ ...data, people: cursor ? [...people, ...data.people] : data.people }),
    );
  const shown = all ? people : people.slice(0, 4);
  const more = () => (all && nextCursor ? void load(nextCursor) : expand(true));
  return { job, shown, more, busy, error, reload: () => void load() };
}
export function JobPeople({ initial }: { initial: JobDetail }) {
  const { job, shown, more, busy, error, reload } = useMembers(initial);
  const [open, show] = useState(false);
  const { peopleCount } = job;
  const added = () => {
    show(false);
    reload();
  };
  return (
    <L.Side>
      <Members>
        <PeopleHead>
          <L.SideTitle>{peopleText(peopleCount)}</L.SideTitle>
          {job.manual && (
            <Action variant="tertiary" disabled={busy} onClick={() => show(true)}>
              Add
            </Action>
          )}
        </PeopleHead>
        {shown.map((person) => (
          <Member key={person.id}>
            <Avatar name={person.name} />
            {person.name}
          </Member>
        ))}
        {(shown.length < job.people.length || job.nextCursor) && (
          <Action variant="tertiary" loading={busy} onClick={more}>
            Show more
          </Action>
        )}
        {error && <span role="alert">{error}</span>}
        {open && <AddPerson job={initial} close={() => show(false)} added={added} />}
      </Members>
    </L.Side>
  );
}
