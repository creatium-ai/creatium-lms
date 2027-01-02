// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { aCourse } from '../../../../../../test/courses';
import { anItem, moduleId, theModules } from '../../../../../../test/modules';
import type { CourseModules, ShownContent } from '../../../../../_api/course-shape';
import { loadSilentTools } from '../silent';

const api = vi.hoisted(() => ({ fetchToolChoices: vi.fn(), fetchModules: vi.fn() }));
vi.mock('../../../../../_api/lti-tools', () => ({ fetchToolChoices: api.fetchToolChoices }));
vi.mock('../../../../../_api/course-modules', () => ({ fetchModules: api.fetchModules }));

const id = (place: number) => `44444444-4444-4444-8444-44444444440${place}`;
const COACH = { id: id(1), name: 'Practice coach', hasResults: false };
const QUIZ = { id: id(2), name: 'Quiz tool', hasResults: true };
const LAB = { id: id(3), name: 'Lab', hasResults: false };
const COURSE = aCourse({ content: null, moduleCounts: { modules: 1, items: 3 }, inOrder: false });
const opens = (toolId: string): ShownContent => ({
  kind: 'lti',
  toolId,
  url: 'https://a.example.org',
});
const lessons = (...tools: (string | null)[]): CourseModules => ({
  ...theModules(),
  modules: [
    {
      id: moduleId(1),
      title: 'One',
      items: tools.map((tool, at) =>
        anItem(at + 1, 'Lesson', tool ? { content: opens(tool) } : {}),
      ),
    },
  ],
});

function answer(modules: CourseModules) {
  vi.clearAllMocks();
  api.fetchModules.mockResolvedValue({ ok: true, data: modules });
  api.fetchToolChoices.mockResolvedValue({ ok: true, data: { items: [COACH, QUIZ, LAB] } });
}

it('names each tool without a result that has a lesson after it', async () => {
  answer(lessons(COACH.id, QUIZ.id, COACH.id, LAB.id));
  expect(await loadSilentTools(COURSE)).toEqual([COACH.name]);
  expect(api.fetchToolChoices).toHaveBeenCalledOnce();
});

it('skips an optional tool even when another lesson follows it', async () => {
  const course = lessons(COACH.id, null);
  course.modules[0]!.items[0]!.optional = true;
  answer(course);
  expect(await loadSilentTools(COURSE)).toEqual([]);
  expect(api.fetchToolChoices).not.toHaveBeenCalled();
});

it('skips a hidden tool, as it blocks nobody', async () => {
  const course = lessons(COACH.id, null);
  course.modules[0]!.items[0]!.hidden = true;
  answer(course);
  expect(await loadSilentTools(COURSE)).toEqual([]);
});

it('asks for no tools where no lesson opens one', async () => {
  answer(lessons(null, null));
  expect(await loadSilentTools(COURSE)).toEqual([]);
  expect(api.fetchToolChoices).not.toHaveBeenCalled();
});

it('asks for nothing for a course that has no order', async () => {
  answer(lessons(COACH.id, null));
  expect(await loadSilentTools(aCourse())).toEqual([]);
  expect(api.fetchModules).not.toHaveBeenCalled();
});

it('says nothing when the lessons or the tools could not be read', async () => {
  const failed = { ok: false, kind: 'error', requestId: null };
  answer(lessons(COACH.id, null));
  api.fetchToolChoices.mockResolvedValue(failed);
  expect(await loadSilentTools(COURSE)).toEqual([]);
  api.fetchModules.mockResolvedValue(failed);
  expect(await loadSilentTools(COURSE)).toEqual([]);
});
