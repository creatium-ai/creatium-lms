'use client';

import type { LearnerStatus } from '@open-lms/contracts';
import { useFileExport } from '../../../_ui/useFileExport';
import { fileNameOf, learnersFileHref, withAmong, withStatus, type Among } from './learner-filter';
import { EXPORT_PROBLEMS } from './learners-copy';
import type { LearnersView, Listed } from './load';
import { usePages } from './usePages';

const UNREAD: Pick<Listed, 'status' | 'among' | 'after'> = { status: 'all', after: null };

/** The list as it is filtered: its address, its pages, and the file with all of it. */
export function useLearnerList(
  course: { id: string; title: string },
  view: Exclude<LearnersView, { kind: 'missing' }>,
  base: string,
) {
  const { status, among = null, after } = view.kind === 'learners' ? view : UNREAD;
  const at = (chosen: Among | null, shown: LearnerStatus) =>
    withStatus(withAmong(base, chosen), shown);
  const address = at(among, status);
  const pages = usePages(address, after);
  const file = useFileExport(learnersFileHref(course.id, status, among), fileNameOf(course.title));
  return {
    address,
    pages,
    file,
    refused: file.problem && { ok: false, text: EXPORT_PROBLEMS[file.problem] },
    filter: (chosen: LearnerStatus) => pages.open(at(among, chosen)),
    choose: (chosen: Among | null) => pages.open(at(chosen, status)),
    /** Out of the team or group, where one is chosen, and else out of the status. */
    everyone: () => pages.open(at(null, among ? status : 'all'), { leave: true }),
  };
}
