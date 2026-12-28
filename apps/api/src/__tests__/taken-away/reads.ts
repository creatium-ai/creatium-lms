import { asks } from '../isolation/requests.js';
import { type Things } from '../isolation/things.js';
import { isRead, namesIn, type Ask } from '../isolation/two-organisations.js';
import { type Company, type Name } from './company.js';
import { type Answer } from './world.js';

const NOWHERE = '00000000-0000-4000-8000-000000000000';

/** Which ones a request is made about, for each thing it can name: one of each sort. */
function everyOne(c: Company): Partial<Record<keyof Things, string[]>> {
  const { ids, divided, film, words } = c.courses;
  const { ada, mona, lena, luis, gina } = c.who;
  const pages = [words, c.shelf.page];
  return {
    person: [ada, mona, lena, luis, gina, c.invite.person, c.scim.person],
    group: [...Object.values(c.groups), c.scim.group],
    unit: Object.values(c.units),
    mapping: [c.mapping],
    course: [ids['By hand'], ids['By both'], ids.Afterwards, ids['A tool'], ids.Unused],
    dividedCourse: [ids['By hand'], ids.Unused],
    videoCourse: [ids['A film']],
    playedCourse: [ids['A film']],
    playedVideo: [film],
    pageItem: [divided.modules[0].items[2].id],
    itemPicture: [words.pictureId],
    page: pages.map(({ pageId }) => pageId),
    pagePicture: pages.map(({ pictureId }) => pictureId),
    path: Object.values(c.paths).map(({ id }) => id),
    libraryItem: Object.values(c.shelf.items),
    ltiTool: Object.values(c.shelf.tools),
  };
}

/** The request about each of the things it names. Of two kinds, the first goes with the first. */
function pathsOf(ask: Ask, all: ReturnType<typeof everyOne>): string[] {
  const names = namesIn(ask, new Proxy({} as Things, { get: () => NOWHERE }));
  const choices = names.map((name) => all[name] ?? [NOWHERE]);
  const most = Math.max(1, ...choices.map(({ length }) => length));
  return Array.from({ length: most }, (_none, i) => {
    const things = names.map((name, k) => [name, choices[k][i % choices[k].length]]);
    return ask.with(Object.fromEntries(things) as Things).path;
  });
}

/** Every read of the API about what the company has, also with the two secret links. */
export function readsOf(c: Company): string[] {
  const all = everyOne(c);
  const signedIn = asks.filter(isRead).flatMap((ask) => pathsOf(ask, all));
  const links = Object.values(c.calendars).map((key) => `/calendar/${key}`);
  return [...new Set([...signedIn, ...links, `/invites/open/${c.invite.token}`])];
}

/** An admin, the lead of a team, an author and a learner. */
export const READERS = ['ada', 'mona', 'arno', 'lena'] as const;
export type Answers = Map<string, Answer>;

export async function readAll(c: Company, who: Name, paths: string[]): Promise<Answers> {
  const answers: Answers = new Map();
  for (const path of paths) {
    answers.set(path, await c.ask(who, 'get', path));
  }
  return answers;
}
