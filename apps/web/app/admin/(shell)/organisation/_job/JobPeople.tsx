import { styled } from '@mui/material/styles';
import type { JobDetail } from '@open-lms/contracts';
import { Avatar } from '@open-lms/maker-ui';
import { useState } from 'react';
import * as L from '../../people/_person/layout';
import { peopleText } from '../_parts/Catalog';
import { AddPerson } from './AddPerson';
import { loadMembers } from './loadPages';
import { Action, Member } from './styles';
import { useChange } from './useChange';
import { useNextFocus } from './useNextFocus';

/** Of the list of people who have the title. */
export const PEOPLE_ID = 'people-with-title';

const Members = styled(L.SideBlock)({ gap: 0, scrollMarginTop: 90 });
const PeopleHead = styled(L.BlockHead)({ minHeight: 44 });

function useMembers(initial: JobDetail) {
  const [members, setMembers] = useState({ page: initial, pages: 1 });
  const job = members.page;
  const [all, expand] = useState(false);

  const { run, busy, error } = useChange();
  const { people, id, nextCursor } = job;
  const load = (current?: typeof members) => run(() => loadMembers(id, current), setMembers);
  const shown = all ? people : people.slice(0, 4);
  const { list, remember } = useNextFocus(shown.length);
  const more = () => {
    remember();
    return all && nextCursor ? void load(members) : expand(true);
  };
  return { list, job, shown, more, busy, error, reload: () => void load() };
}
export function JobPeople({ initial }: { initial: JobDetail }) {
  const { list, job, shown, more, busy, error, reload } = useMembers(initial);
  const [open, show] = useState(false);
  const { peopleCount } = job;
  const added = () => {
    show(false);
    reload();
  };
  return (
    <L.Side>
      <Members ref={list} id={PEOPLE_ID} tabIndex={-1}>
        <PeopleHead>
          <L.SideTitle>{peopleText(peopleCount)}</L.SideTitle>
          {job.manual && (
            <Action variant="tertiary" disabled={busy} onClick={() => show(true)}>
              Add
            </Action>
          )}
        </PeopleHead>
        {shown.map((person) => (
          <Member key={person.id} data-more-row tabIndex={-1}>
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
