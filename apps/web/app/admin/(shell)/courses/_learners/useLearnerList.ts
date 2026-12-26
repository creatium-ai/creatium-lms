'use client';

import type { LearnerStatus } from '@open-lms/contracts';
import { useFileExport } from '../../../_ui/useFileExport';
import { fileNameOf, learnersFileHref, withStatus } from './learner-filter';
import { EXPORT_PROBLEMS, STATUS_WORDS } from './learners-copy';
import type { LearnersView } from './load';
import { usePages } from './usePages';

/** The list as it is filtered: its address, its pages, and the file with all of it. */
export function useLearnerList(
  course: { id: string; title: string },
  view: Exclude<LearnersView, { kind: 'missing' }>,
  base: string,
) {
  const { status, after } =
    view.kind === 'learners' ? view : { status: 'all' as const, after: null };
  const address = withStatus(base, status);
  const pages = usePages(address, after);
  const name = fileNameOf(`${STATUS_WORDS[status]}, ${course.title}`);
  const file = useFileExport(learnersFileHref(course.id, status), name);
  return {
    address,
    pages,
    file,
    refused: file.problem && { ok: false, text: EXPORT_PROBLEMS[file.problem] },
    filter: (chosen: LearnerStatus) => pages.open(withStatus(base, chosen)),
    everyone: () => pages.open(base, { leave: true }),
  };
}
