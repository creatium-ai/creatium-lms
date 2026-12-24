'use client';

import { Breadcrumbs, CopyButton, Notice } from '@open-lms/maker-ui';
import type { JSX, ReactNode } from 'react';
import type { Course } from '../../../../_api/course-shape';
import { isPackageKind } from '../../../../_api/package-kind';
import { ActionLink, ShellLink } from '../../../_ui/parts';
import { LIVE_COPY, STATE_COPY } from '../_copy/courses';
import { HIDDEN_COPY, hiddenText } from '../_copy/hidden';
import { COURSES_PATH } from '../_list/list-state';
import { PACKAGE_COPY } from '../_package/package-copy';
import { packagePath } from '../_package/paths';
import { videoPath } from '../_upload/paths';
import { UPLOAD_COPY } from '../_upload/upload-copy';
import {
  canPublish,
  contentPath,
  editPath,
  publishPath,
  type CourseState,
  type LearnerCounts,
} from './model';
import { PublishControl, PublishMessage } from './PublishControl';
import type { ModulesView } from '../_modules/load';
import { SavedOutline, WHOLE } from './SavedOutline';
import * as S from './styles';
import { useCopyLink } from './useCopyLink';
import { usePublish, type Publishing } from './usePublish';

type Copying = ReturnType<typeof useCopyLink>['copying'];

export const Trail = ({ current }: { current: string }): JSX.Element => (
  <Breadcrumbs
    items={[{ label: 'Courses', href: COURSES_PATH }, { label: current }]}
    linkComponent={ShellLink}
  />
);

const ADD_LENGTH = 'Add the length';
const ADD_CONTENT = 'Add content';

/** Who does not see the course, and what is in the way of publishing it. Usually nothing. */
function Standing({ course, state, counts }: CourseSummaryProps): JSX.Element | null {
  const hidden = hiddenText({ state, counts });
  const missing = state === 'needs_length' || state === 'no_content';
  if (hidden === null && !missing) {
    return null;
  }
  const publish = canPublish(state) ? (
    <ActionLink href={publishPath(course.id)}>{HIDDEN_COPY.publish}</ActionLink>
  ) : undefined;
  return (
    <Notice tone="info" action={publish}>
      {hidden === null ? null : <b>{hidden}. </b>}
      {missing ? STATE_COPY[state].meaning : HIDDEN_COPY.next}
    </Notice>
  );
}

interface Way {
  label: string;
  href: string;
}

export interface CourseSummaryProps {
  course: Course;
  state: CourseState;
  /** How many learners it has, for a draft. Null or left out when that is not known. */
  counts?: LearnerCounts | null;
  /** What it is made of. */
  content?: ModulesView;
  /** What was just done. */
  notice?: ReactNode;
  /** What follows the curriculum. */
  children?: ReactNode;
}

/** What a course that opens one thing of its own can have in its place: a file of the same type. */
function replacedIn({ id, content }: Course): Way[] {
  if (content?.kind === 'video') {
    return [{ label: UPLOAD_COPY.replace, href: videoPath(id) }];
  }
  return content !== null && isPackageKind(content.kind)
    ? [{ label: PACKAGE_COPY.replace, href: packagePath(id) }]
    : [];
}

/**
 * A library item starts as an empty course that waits for its file. Whoever leaves before the file
 * is in finds the way back here; the video page then carries on with what was sent.
 */
function uploadsInto({ id, moduleCounts }: Course): Way[] {
  return moduleCounts === undefined
    ? [
        { label: UPLOAD_COPY.upload, href: videoPath(id) },
        { label: PACKAGE_COPY.upload, href: packagePath(id) },
      ]
    : [];
}

/** What to do next with what the course opens. One with nothing in it yet gets modules or a file. */
function waysOf({ course, state }: CourseSummaryProps): Way[] {
  const length = state === 'needs_length' ? [ADD_LENGTH] : [];
  if (course.content === null) {
    const labels = state === 'no_content' ? [ADD_CONTENT] : length;
    const add = labels.map((label) => ({ label, href: contentPath(course.id) }));
    return [...add, ...uploadsInto(course)];
  }
  const edit = length.map((label) => ({ label, href: editPath(course.id) }));
  return [...replacedIn(course), ...edit];
}

/** What can be done with the course, under the facts about it. */
function Actions(props: CourseSummaryProps & { publishing: Publishing; copying: Copying }) {
  const { course, state, publishing, copying } = props;
  return (
    <>
      {waysOf(props).map(({ label, href }) => (
        <ActionLink key={href} href={href}>
          {label}
        </ActionLink>
      ))}
      {state === 'published' ? (
        <CopyButton {...copying} label={LIVE_COPY.copyLink} copiedLabel={LIVE_COPY.copied} />
      ) : null}
      <PublishControl id={course.id} state={state} publishing={publishing} />
    </>
  );
}

/** The way back, what is in the way, then the course as its last step showed it. */
export function CourseSummary(props: CourseSummaryProps): JSX.Element {
  const { course, state, content = WHOLE, notice, children } = props;
  const publishing = usePublish(course.id);
  const { copying, refused } = useCopyLink(course.id);
  return (
    <>
      <Trail current={course.title} />
      <S.Messages>
        <Standing {...props} />
        <PublishMessage outcome={publishing.outcome} />
        {state === 'published' && refused ? (
          <div role="alert">
            <Notice tone="warning">{refused}</Notice>
          </div>
        ) : null}
        {notice}
      </S.Messages>
      <SavedOutline
        course={course}
        content={content}
        actions={<Actions {...props} publishing={publishing} copying={copying} />}
      >
        {children}
      </SavedOutline>
    </>
  );
}
