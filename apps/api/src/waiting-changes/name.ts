import { type DraftChange } from '@open-lms/contracts';
import { type CourseNow } from '../draft-courses/course-now.js';

const sameId = (id: string | null, asked: string): boolean => id === asked.toLowerCase();

function kept({ outline: { modules } }: CourseNow, change: DraftChange): string | null | undefined {
  const items = modules.flatMap((module) => module.items);
  switch (change.kind) {
    case 'new_module':
    case 'new_page_lesson':
    case 'new_link_lesson':
      return change.body.title;
    case 'module':
      return modules.find(({ id }) => sameId(id, change.params.moduleId))?.title;
    case 'lesson':
      return items.find(({ id }) => sameId(id, change.params.lessonId))?.title;
    case 'page':
      return items.find(({ pageId }) => sameId(pageId, change.params.pageId))?.title;
    default:
      return undefined;
  }
}

/** What a change is about, by the name people see. The course's own when that thing is gone. */
export const nameOf = (now: CourseNow, change: DraftChange): string =>
  kept(now, change) ?? now.course.title;
