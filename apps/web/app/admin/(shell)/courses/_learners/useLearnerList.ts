'use client';

import type { LearnerFileField, LearnerStatus } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import { useFileExport } from '../../../_ui/useFileExport';
import { fileNameOf, learnersFileHref, withAmong, withStatus, type Among } from './learner-filter';
import { EXPORT_PROBLEMS, STATUS_WORDS } from './learners-copy';
import type { LearnersView, Listed } from './load';
import { usePages } from './usePages';

const UNREAD: Pick<Listed, 'status' | 'among' | 'after'> = { status: 'all', after: null };

type Filters = { among: Among | null; status: LearnerStatus };

/**
 * What to open next. A choice can be made while the page of the last one is on its way, and then
 * it adds to that one. The page that comes decides again.
 */
function useAsked(view: object, shown: Filters) {
  const asked = useRef({ view, filters: shown });
  return (change: Partial<Filters>): Filters => {
    const from = asked.current.view === view ? asked.current.filters : shown;
    const filters = { ...from, ...change };
    asked.current = { view, filters };
    return filters;
  };
}

/** The list as it is filtered: its address, its pages, and the file with all of it. */
export function useLearnerList(
  course: { id: string; title: string },
  view: Exclude<LearnersView, { kind: 'missing' }>,
  base: string,
) {
  const { status, among = null, after } = view.kind === 'learners' ? view : UNREAD;
  const at = (filters: Filters) => withStatus(withAmong(base, filters.among), filters.status);
  const address = at({ among, status });
  const next = useAsked(view, { among, status });
  const pages = usePages(address, after);
  const words = [STATUS_WORDS[status], among?.name, course.title].filter(Boolean).join(', ');
  const [fields, setFields] = useState<readonly LearnerFileField[]>();
  const file = useFileExport(learnersFileHref(course.id, status, among, fields), fileNameOf(words));
  return {
    courseId: course.id,
    address,
    pages,
    file,
    fields,
    setFields,
    refused: file.problem && { ok: false, text: EXPORT_PROBLEMS[file.problem] },
    filter: (chosen: LearnerStatus) => pages.open(at(next({ status: chosen }))),
    choose: (chosen: Among | null) => pages.open(at(next({ among: chosen }))),
    /** Out of the team or group, where one is chosen, and else out of the status. */
    everyone: () =>
      pages.open(at(next({ among: null, ...(among ? {} : { status: 'all' }) })), { leave: true }),
  };
}
