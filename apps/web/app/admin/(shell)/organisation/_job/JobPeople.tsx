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

function append(job: JobDetail, page: JobDetail) {
  const people = [...job.people, ...page.people];
  const unique = new Set(people.map((person) => person.id));
  if (job.peopleCount !== page.peopleCount || unique.size !== people.length) {
    return null;
  }
  return { ...page, people };
}

async function loadMore(job: JobDetail, pages: number) {
  const next = await jobPage(job.id, { cursor: job.nextCursor! });
  if (!next.ok) {
    return next;
  }
  const combined = append(job, next.data);
  if (combined) {
    return { ok: true as const, data: combined };
  }
  // Replay the requested pages once using only fresh cursors.
  const first = await jobPage(job.id);
  if (!first.ok) {
    return first;
  }
  let fresh = first.data;
  for (let n = 1; n < pages && fresh.nextCursor; n++) {
    const page = await jobPage(job.id, { cursor: fresh.nextCursor });
    if (!page.ok) {
      return page;
    }
    const merged = append(fresh, page.data);
    if (!merged) {
      throw new Error('Job membership changed again during refresh');
    }
    fresh = merged;
  }
  return { ok: true as const, data: fresh };
}

function useMembers(initial: JobDetail) {
  const [{ job, pages }, setMembers] = useState({ job: initial, pages: 1 });
  const [all, expand] = useState(false);

  const { run, busy, error } = useChange();
  const { people, id, nextCursor } = job;
  const load = (count: number) =>
    run(
      () => (count === 1 ? jobPage(id) : loadMore(job, count)),
      (data) => setMembers({ job: data, pages: count }),
    );
  const shown = all ? people : people.slice(0, 4);
  const more = () => (all && nextCursor ? void load(pages + 1) : expand(true));
  return { job, shown, more, busy, error, reload: () => void load(1) };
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
