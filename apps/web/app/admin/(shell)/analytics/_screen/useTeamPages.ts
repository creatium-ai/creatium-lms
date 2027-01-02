import type { RemotePage, RemotePageRequest } from '@open-lms/maker-ui';
import { useRef } from 'react';
import { TEAMS_PATH } from './address';
import * as C from './copy';
import { teamLabels } from './team-labels';
import type { TeamOption, TeamsFound } from './teams';

/** The choice that takes the filter off. */
export const EVERY_TEAM = 'all';

type Page = Extract<TeamsFound, { kind: 'found' }>;

async function readTeams(query: string, after: string | null, signal: AbortSignal): Promise<Page> {
  const params = new URLSearchParams({ q: query, ...(after === null ? {} : { after }) });
  const answer = await fetch(`${TEAMS_PATH}?${params}`, { signal });
  const found = answer.ok ? ((await answer.json()) as TeamsFound) : null;
  if (found?.kind !== 'found') {
    throw new Error('search failed');
  }
  return found;
}

function optionsOf(teams: TeamOption[], seen: Page[]) {
  const label = teamLabels(
    seen.flatMap((part) => part.teams),
    (team) => team.path,
  );
  return teams.map((team) => ({
    value: team.id,
    label: label(team),
    ...(team.path === '' ? {} : { description: team.path }),
  }));
}

/** The filter asks for numbered pages and the API gives cursors, so each one is remembered. */
export function useTeamPages(): (request: RemotePageRequest) => Promise<RemotePage> {
  const search = useRef<{ query: string; pages: Page[] }>({ query: '', pages: [] });
  return async ({ query, page, signal }) => {
    const pages = search.current.query === query ? search.current.pages : [];
    const found = await readTeams(query, pages[page - 2]?.next ?? null, signal);
    signal.throwIfAborted();
    // Preserve known siblings on Back, but discard later pages when the cursor changes.
    if (pages[page - 1]?.next !== found.next) {
      pages.splice(page);
    }
    pages[page - 1] = found;
    search.current = { query, pages };
    const first = page === 1 && query.trim() === '';
    const every = first ? [{ value: EVERY_TEAM, label: C.EVERY_TEAM }] : [];
    return { options: [...every, ...optionsOf(found.teams, pages)], hasMore: found.next !== null };
  };
}
