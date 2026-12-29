'use client';

import type { JSX } from 'react';
import type { Course, CourseModules, ShownContent } from '../../../../_api/course-shape';
import { SEE_AS_LEARNER, STATE_COPY } from '../_copy/courses';
import { CoursesProblem } from '../_list/CoursesProblem';
import { draftOf } from '../_modules/draft';
import type { ModulesView } from '../_modules/load';
import { curriculumOf, curriculumOfModules } from '../_outline/course-modules';
import { CourseOutline } from '../_outline/CourseOutline';
import { ContentWays, EditLink } from '../_outline/details-styles';
import { asLearnerPath, contentPath, editPath, stateOf } from './model';

export const WHOLE = { kind: 'whole' } as const;

/**
 * For a page that publishes nothing: a course that was never divided says itself what it opens, so
 * that is shown when its modules could not be read.
 */
export const knownOf = ({ moduleCounts }: Course, content: ModulesView): ModulesView =>
  content.kind === 'problem' && moduleCounts === undefined ? WHOLE : content;

/** Everything in it that opens, when that is known. */
export const contentsOf = (content: ModulesView): ShownContent[] | undefined =>
  content.kind === 'modules'
    ? content.modules.modules.flatMap(({ items }) => items.map((item) => item.content))
    : undefined;

/** The one part of a course that was never divided has no name. */
function curriculumRead(read: CourseModules) {
  const [first] = read.modules;
  if (first === undefined) {
    return [];
  }
  return first.title === null
    ? curriculumOf({ content: first.items[0]?.content ?? null })
    : curriculumOfModules(draftOf(read));
}

/**
 * What the course is made of, or that it could not be read. Its modules are always shown as they
 * were read, as whoever publishes sends the revision of that read: the course was read before it.
 */
export function partsOf(course: Course, content: ModulesView) {
  if (content.kind === 'problem') {
    const problem = <CoursesProblem problem={content.problem} />;
    return { modules: curriculumOf(course), counts: course.moduleCounts, problem };
  }
  return {
    modules: content.kind === 'whole' ? curriculumOf(course) : curriculumRead(content.modules),
  };
}

/** What can be done with its lessons: look at them as a learner, once there are any, and change them. */
function ContentLinks({ course, content }: SavedOutlineProps): JSX.Element {
  const canChange = content.kind === 'modules' && content.modules.canChange;
  const isEmpty = stateOf(course, contentsOf(content)) === 'no_content';
  return (
    <ContentWays>
      {isEmpty ? null : <EditLink href={asLearnerPath(course.id)}>{SEE_AS_LEARNER}</EditLink>}
      {canChange ? <EditLink href={contentPath(course.id)}>Edit content</EditLink> : null}
    </ContentWays>
  );
}

export interface SavedOutlineProps {
  course: Course;
  content: ModulesView;
}

/** A saved course in its last step. */
export function SavedOutline({ course, content }: SavedOutlineProps): JSX.Element {
  const edit = <EditLink href={editPath(course.id)}>Edit details</EditLink>;
  return (
    <CourseOutline
      title={course.title}
      description={course.description}
      objectives={course.objectives}
      category={course.category}
      cover={course}
      status={STATE_COPY[stateOf(course)].label}
      {...partsOf(course, content)}
      edit={edit}
      editContent={<ContentLinks course={course} content={content} />}
    />
  );
}
