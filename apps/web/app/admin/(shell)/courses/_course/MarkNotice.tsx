import { Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { Course } from '../../../../_api/course-shape';
import { COPY_COURSE } from '../_copy/copy';
import { MARK_COPY } from '../_copy/courses';
import { AI_KINDS } from '../_mayread/copy';
import type { ModulesView } from '../_modules/load';

/** Why the page was opened: after saving, or to enrol people straight away. */
export type Mark = 'added' | 'changed' | 'copied' | 'enrol' | null;

const isAi = ({ content }: Course): boolean => AI_KINDS.some((kind) => kind === content?.kind);

interface MarkNoticeProps {
  mark: Mark;
  course: Course;
  content: ModulesView;
}

/** Whether a lesson or a module of it opens on one day for everyone. A copy has the same day. */
const hasFixedDays = (content: ModulesView): boolean =>
  content.kind === 'modules' &&
  content.modules.modules.some(({ opens, items }) =>
    [opens, ...items.map((item) => item.opens)].some((one) => one && 'at' in one),
  );

/** What was just done. A copied coach starts without what the first one may read of a learner. */
export function MarkNotice({ mark, course, content }: MarkNoticeProps): JSX.Element | null {
  if (mark === 'added' && course.published) {
    return <Notice tone="info">{MARK_COPY.addedLive}</Notice>;
  }
  if (mark === 'copied') {
    return (
      <Notice tone="info">
        {course.published ? MARK_COPY.copiedLive : MARK_COPY.copied}
        {hasFixedDays(content) ? ` ${COPY_COURSE.sameDays}` : null}
        {isAi(course) ? ` ${COPY_COURSE.readsNothing}` : null}
      </Notice>
    );
  }
  return mark === null || mark === 'enrol' ? null : <Notice tone="info">{MARK_COPY[mark]}</Notice>;
}
