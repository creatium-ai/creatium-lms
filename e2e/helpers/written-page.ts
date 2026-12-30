import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { SavedPage, type CourseModules, type ItemContentInput } from '@open-lms/contracts';
import { MOCK_API_PORT } from '../mock-api/personas';

const MODULES_OF = (courseId: string) =>
  `http://localhost:${MOCK_API_PORT}/courses/${courseId}/modules`;

async function addPage(request: APIRequestContext, token: string, text?: string): Promise<string> {
  const content = text ? [{ type: 'paragraph', content: [{ type: 'text', text }] }] : [];
  const response = await request.post(`http://localhost:${MOCK_API_PORT}/lesson-pages`, {
    headers: { authorization: `Bearer ${token}` },
    data: { doc: { type: 'doc', content } },
  });
  expect(response.ok(), 'mock API took the page').toBe(true);
  return SavedPage.parse(await response.json()).id;
}

/** Adds a page that was written here to the library. */
export async function addWrittenItem(
  _page: Page,
  request: APIRequestContext,
  { token, title }: { token: string; title: string },
): Promise<void> {
  const pageId = await addPage(request, token);
  const answer = await request.post(`http://localhost:${MOCK_API_PORT}/library-items`, {
    headers: { authorization: `Bearer ${token}` },
    data: { title, description: null, content: { kind: 'page', pageId }, thumbnailUrl: null },
  });
  expect(answer.ok(), 'mock API took the page').toBe(true);
}

export interface WrittenLesson {
  title: string;
  pageId: string;
  /** Another admin puts a package into the page. The mock API then says it plays one. */
  packBehind: () => Promise<string>;
}

/** Adds a lesson that was written here, without a package in it, to the first module. */
export async function addWrittenLesson(
  _page: Page,
  request: APIRequestContext,
  {
    token,
    courseId,
    title,
    text,
  }: { token: string; courseId: string; title: string; text?: string },
): Promise<WrittenLesson> {
  const pageId = await addPage(request, token, text);
  const headers = { authorization: `Bearer ${token}` };
  const put = async (kind: 'page' | 'scorm'): Promise<string> => {
    const before = await request.get(MODULES_OF(courseId), { headers });
    const { revision, modules } = (await before.json()) as CourseModules;
    const content: ItemContentInput = { kind, pageId };
    const [first, ...others] = modules.map((module) => ({
      id: module.id,
      title: module.title ?? '',
      items: module.items
        .filter((item) => item.title !== title)
        .map((item) => ({ id: item.id, title: item.title, description: item.description })),
    }));
    const mine = modules.flatMap(({ items }) => items).find((item) => item.title === title);
    const lesson = { ...(mine && { id: mine.id }), title, description: null, content };
    const next = [{ ...first, items: [...(first?.items ?? []), lesson] }, ...others];
    const answer = await request.put(MODULES_OF(courseId), {
      headers,
      data: { revision, modules: next },
    });
    expect(answer.ok(), 'mock API took the lesson').toBe(true);
    const saved = (await answer.json()) as CourseModules;
    return saved.modules[0]?.items.at(-1)?.id ?? '';
  };
  await put('page');
  return { title, pageId, packBehind: () => put('scorm') };
}
