import { type ChangedModule, type ChangedPage } from '@open-lms/contracts';
import { type By, type ChangeKind, type ChangeOf, logChange } from './by.js';
import { changeDetails } from './details.js';
import { addLinkLesson, addModule, changeLesson, changeModule } from './modules.js';
import { addPageLesson, rewritePage } from './pages.js';

type InModules = Pick<ChangedModule, 'revision' | 'moduleId'>;
type InLesson = InModules & { lessonId: string };
type InPage = Pick<ChangedPage, 'pageId' | 'pageRevision'>;

/** What each change made: ids, and the revisions that the next change needs. */
export interface Made {
  details: { detailsRevision: string };
  new_module: InModules;
  module: InModules;
  new_page_lesson: InLesson & InPage;
  new_link_lesson: InLesson;
  lesson: InLesson;
  page: InPage;
}

type Apply = { [Kind in ChangeKind]: (by: By, change: ChangeOf<Kind>) => Promise<Made[Kind]> };

const APPLY: Apply = {
  details: changeDetails,
  new_module: addModule,
  module: changeModule,
  new_page_lesson: addPageLesson,
  new_link_lesson: addLinkLesson,
  lesson: changeLesson,
  page: rewritePage,
};

/**
 * Carries out one change to a course that isn't published, by the rules a person's own save goes
 * by. It either writes all of it or throws why nothing was written.
 */
export async function applyDraftChange<Kind extends ChangeKind>(
  by: By,
  change: ChangeOf<Kind> & { kind: Kind },
): Promise<Made[Kind]> {
  const made = await APPLY[change.kind](by, change);
  logChange(by, change.kind, { courseId: change.params.courseId, ...made });
  return made;
}
