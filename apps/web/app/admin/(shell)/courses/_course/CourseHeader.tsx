'use client';

import { Breadcrumbs, CopyButton, Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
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
import { CourseHero } from './CourseHero';
import { WHOLE } from './SavedOutline';
import * as S from './styles';
import { useCopyLink } from './useCopyLink';
import { usePublish } from './usePublish';

export const Trail = ({ current }: { current: string }): JSX.Element => (
  <Breadcrumbs
    items={[{ label: 'Courses', href: COURSES_PATH }, { label: current }]}
    linkComponent={ShellLink}
  />
);

const ADD_LENGTH = 'Add the length';
const ADD_CONTENT = 'Add content';

/** Who does not see the course, and what is in the way of publishing it. Usually nothing. */
function Standing({ course, state, counts }: CourseHeaderProps): JSX.Element | null {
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

export interface CourseHeaderProps {
  course: Course;
  state: CourseState;
  /** How many learners it has, for a draft. Null or left out when that is not known. */
  counts?: LearnerCounts | null;
  /** What it is made of, for the facts about it. */
  content?: ModulesView;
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
function waysOf({ course, state }: CourseHeaderProps): Way[] {
  const length = state === 'needs_length' ? [ADD_LENGTH] : [];
  if (course.content === null) {
    const labels = state === 'no_content' ? [ADD_CONTENT] : length;
    const add = labels.map((label) => ({ label, href: contentPath(course.id) }));
    return [...add, ...uploadsInto(course)];
  }
  const edit = length.map((label) => ({ label, href: editPath(course.id) }));
  return [...replacedIn(course), ...edit];
}

/** The way back, then the course and what can be done with it. */
export function CourseHeader(props: CourseHeaderProps): JSX.Element {
  const { course, state, content = WHOLE } = props;
  const publishing = usePublish(course.id);
  const { copying, refused } = useCopyLink(course.id);
  const live = state === 'published';
  return (
    <>
      <Trail current={course.title} />
      <CourseHero course={course} content={content}>
        {waysOf(props).map(({ label, href }) => (
          <ActionLink key={href} href={href}>
            {label}
          </ActionLink>
        ))}
        {live ? (
          <CopyButton {...copying} label={LIVE_COPY.copyLink} copiedLabel={LIVE_COPY.copied} />
        ) : null}
        <PublishControl id={course.id} state={state} publishing={publishing} />
      </CourseHero>
      <S.Messages>
        <Standing {...props} />
        <PublishMessage outcome={publishing.outcome} />
        {live && refused ? (
          <div role="alert">
            <Notice tone="warning">{refused}</Notice>
          </div>
        ) : null}
      </S.Messages>
    </>
  );
}
