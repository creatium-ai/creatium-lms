import { seedCaptions, seedCourseFile, seedPage } from '@open-lms/db/testing';
import { storeVideo } from '../isolation/things.js';
import { type Ids } from './company.js';
import { type UndoableWorld } from './world.js';

const LINK = (name: string) => ({ kind: 'link', url: `https://learn.example.test/${name}` });

const TOOL = (name: string) => ({
  name,
  loginUrl: 'https://tool.example.test/login',
  redirectUris: ['https://tool.example.test/launch'],
  targetLinkUri: 'https://tool.example.test/launch',
  key: { kind: 'jwks_url', url: 'https://tool.example.test/jwks' },
});

/** Outside tools and library items, some of which only a draft uses. */
export async function shelf({ sure, db, org }: UndoableWorld) {
  const tool = async (name: string) =>
    (await sure('ada', 'post', '/admin/lti/tools', TOOL(name))).id;
  const item = async (title: string, content: object) =>
    (await sure('ada', 'post', '/library-items', { title, content })).id;
  const [Simulator, Whiteboard] = [await tool('Simulator'), await tool('Whiteboard')];
  const kept = await seedPage(db, org, 'Words kept in the library');
  return {
    tools: { Simulator, Whiteboard },
    page: kept,
    items: {
      Handbook: await item('Handbook', LINK('handbook')),
      Leaflet: await item('Leaflet', { kind: 'page', pageId: kept.pageId }),
      Sketching: await item('Sketching', { kind: 'lti', toolId: Whiteboard }),
    },
  };
}
export type Shelf = Awaited<ReturnType<typeof shelf>>;

/**
 * What each course is for is in its name. Each has a category, and the last two are drafts that
 * nobody was ever enrolled in.
 */
export const COURSES = {
  'By hand': 'Safety',
  'By group': 'Safety',
  'By team': 'Safety',
  'By both': 'Skills',
  'By path': 'Skills',
  Afterwards: 'Skills',
  'A tool': 'Skills',
  'A film': 'Skills',
  Unused: 'Rarely',
  'After unused': 'Rarely',
} as const;
export type CourseName = keyof typeof COURSES;

interface Modules {
  revision: number;
  modules: { id: string; title: string; items: { id: string; title: string }[] }[];
}

export async function courses(w: UndoableWorld, { tools, items }: Shelf) {
  const { sure, db, org, media } = w;
  const ids: Partial<Ids<CourseName>> = {};
  for (const [title, category] of Object.entries(COURSES)) {
    const content =
      title === 'A tool' ? { kind: 'lti', toolId: tools.Simulator } : LINK(title.replace(' ', '-'));
    const divided = title === 'By hand' || title === 'Unused';
    const body = { title, category, ...(!divided && { content }) };
    ids[title as CourseName] = (await sure('arno', 'post', '/courses', body)).id;
  }
  const all = ids as Ids<CourseName>;
  const film = await seedCourseFile(db, org, all['A film']);
  await storeVideo(db, media, { playedCourse: all['A film'] });
  await seedCaptions(db, org, film.id);
  const words = await seedPage(db, org, 'Real words of a lesson');
  const lessons = [
    { libraryItemId: items.Handbook },
    { title: 'Try it', content: { kind: 'lti', toolId: tools.Simulator } },
    { title: 'Read it', content: { kind: 'page', pageId: words.pageId } },
    { title: 'Look it up', content: LINK('look-it-up') },
  ];
  const place = (course: string, modules: object[]) =>
    sure<Modules>('arno', 'put', `/courses/${course}/modules`, { revision: 0, modules });
  const divided = await place(all['By hand'], [
    { title: 'Start', items: lessons },
    { title: 'Finish', items: [{ title: 'The end', content: LINK('the-end') }] },
  ]);
  await place(all.Unused, [
    {
      title: 'Alone',
      items: [
        { libraryItemId: items.Handbook },
        { libraryItemId: items.Sketching },
        { title: 'Draw it', content: { kind: 'lti', toolId: tools.Whiteboard } },
      ],
    },
  ]);
  for (const [title, id] of Object.entries(all)) {
    if (title !== 'Unused') {
      await sure('arno', 'post', `/courses/${id}/publish`);
    }
  }
  return { ids: all, film: film.id, divided, words };
}
