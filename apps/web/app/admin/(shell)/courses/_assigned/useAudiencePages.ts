import type { RemotePage, RemotePageRequest, SelectOption } from '@open-lms/maker-ui';
import { useRef } from 'react';
import { findAudiencesAction } from '../_actions/actions';
import type { Audience } from '../_actions/assign';
import { describe } from './assign-copy';
import {
  FIRST_OF_TEAMS,
  FIRST_PAGE,
  placesFor,
  takePage,
  withAnswer,
  type PageStart,
} from './audience-pages';

const optionOf = (audience: Audience): SelectOption => ({
  value: audience.id,
  label: audience.name,
  description: describe(audience),
});

/** Synced teams may share a name and a place. Those get a short ID, as in a report. */
function named(team: Audience, seen: Audience[]): Audience {
  const same = seen.filter((one) => one.name === team.name && describe(one) === describe(team));
  return same.length > 1 ? { ...team, name: `${team.name} (${team.id.slice(0, 8)})` } : team;
}

const isTeam = (item: Audience) => item.kind === 'unit' && item.unitKind === 'team';

async function readMore(start: PageStart, { query, pageSize, signal }: RemotePageRequest) {
  signal.throwIfAborted();
  const asked = placesFor(start, pageSize);
  const answer = await findAudiencesAction(query, asked);
  if (answer.kind === 'failed') {
    throw new Error('search failed');
  }
  return withAnswer(start, asked, answer);
}

// Keep the next batch of teams so Next never opens a page of just divisions.
async function findTeams(start: PageStart, request: RemotePageRequest) {
  let next = start;
  while (!next.units.waiting.length && next.units.at !== 'skip') {
    const { groups, units } = await readMore(next, request);
    next = { groups, units: { ...units, waiting: units.waiting.filter(isTeam) } };
  }
  return next;
}

async function readPage(start: PageStart, request: RemotePageRequest, teamsOnly: boolean) {
  if (!teamsOnly) {
    return takePage(await readMore(start, request), request.pageSize);
  }
  const page = takePage(await findTeams(start, request), request.pageSize);
  const rest = await findTeams(page.rest, request);
  return { items: page.items, rest, hasMore: rest.units.waiting.length > 0 };
}

/** Hiding groups still allows divisions unless the picker asks for teams only. */
export function useAudiencePages({ groups = true, teamsOnly = false } = {}): {
  loadPage: (request: RemotePageRequest) => Promise<RemotePage>;
  found: (id: string) => Audience | undefined;
} {
  const seen = useRef(new Map<string, Audience>());
  const starts = useRef(new Map<string, PageStart>());
  const originals = useRef(new Map<string, Audience>());
  const loadPage = async (request: RemotePageRequest): Promise<RemotePage> => {
    const { query, page } = request;
    const first = groups && !teamsOnly ? FIRST_PAGE : FIRST_OF_TEAMS;
    const start = (page > 1 && starts.current.get(`${page}:${query}`)) || first;
    const { items: read, rest, hasMore } = await readPage(start, request, teamsOnly);
    request.signal.throwIfAborted();
    starts.current.set(`${page + 1}:${query}`, rest);
    read.forEach((audience) => originals.current.set(audience.id, audience));
    // Teams come by name, so the twin of the last one here is among the next.
    const all = [...originals.current.values(), ...rest.units.waiting];
    const items = teamsOnly ? read.map((team) => named(team, all)) : read;
    items.forEach((audience) => seen.current.set(audience.id, audience));
    return { options: items.map(optionOf), hasMore };
  };
  return { loadPage, found: (id) => seen.current.get(id) };
}
