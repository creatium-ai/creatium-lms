import { Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { Course } from '../../../../_api/course-shape';
import { COPY_COURSE, START_AGAIN } from '../_copy/copy';
import { MARK_COPY } from '../_copy/courses';
import { AI_KINDS } from '../_mayread/copy';
import type { ModulesView } from '../_modules/load';

/** Why the page was opened: after saving, or to enrol people straight away. */
export type Mark = 'added' | 'changed' | 'copied' | 'again' | 'offered' | 'enrol' | null;

const isAi = ({ content }: Course): boolean => AI_KINDS.some((kind) => kind === content?.kind);

const COPIES: readonly Mark[] = ['copied', 'again', 'offered'];
const DONE = { ...MARK_COPY, again: START_AGAIN.again, offered: START_AGAIN.offered };

/** A press after a lost answer opens the copy as it is by now, which can be published. */
const doneText = (mark: keyof typeof DONE, published: boolean): string =>
  published && (mark === 'copied' || mark === 'again') ? DONE.copiedLive : DONE[mark];

/** Who would get the copy by its category. Not once it is published: they have it by then. */
function categoryText(mark: Mark, { category, published }: Course): string {
  if (published) {
    return '';
  }
  if (category) {
    return ` ${COPY_COURSE.inCategory(category)}`;
  }
  return mark === 'copied' ? '' : ` ${START_AGAIN.noCategory}`;
}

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

/** What else there is to know of a copy, each with a space before it. */
function CopyText({ mark, course, content }: MarkNoticeProps): JSX.Element {
  return (
    <>
      {categoryText(mark, course)}
      {hasFixedDays(content) ? ` ${COPY_COURSE.sameDays}` : null}
      {isAi(course) ? ` ${COPY_COURSE.readsNothing}` : null}
    </>
  );
}

/** What was just done. A copied coach starts without what the first one may read of a learner. */
export function MarkNotice(props: MarkNoticeProps): JSX.Element | null {
  const { mark, course } = props;
  if (mark === 'added' && course.published) {
    return <Notice tone="info">{MARK_COPY.addedLive}</Notice>;
  }
  if (mark === null || mark === 'enrol') {
    return null;
  }
  return (
    <Notice tone={mark === 'offered' ? 'warning' : 'info'}>
      {doneText(mark, course.published)}
      {COPIES.includes(mark) ? <CopyText {...props} /> : null}
    </Notice>
  );
}
