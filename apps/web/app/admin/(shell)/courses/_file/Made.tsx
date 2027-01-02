'use client';

import { ArrowRightIcon, Notice } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX, type ReactNode } from 'react';
import type { ImportedCourse } from '../../../../_api/course-file-answer';
import { ActionLink } from '../../../_ui/parts';
import { holdsText } from '../_copy/courses';
import { FILE_COPY as C } from '../_copy/course-file';
import { coursePath } from '../_course/model';
import { PACKAGE_COPY } from '../_package/package-copy';
import { Reasons } from '../_package/styles';
import * as U from '../_upload/styles';

/** The lessons that opened a tool, by name, so that someone can add them again. */
function ToolsLeftOut({ toolsLeftOut }: Pick<ImportedCourse, 'toolsLeftOut'>): JSX.Element | null {
  const [first] = toolsLeftOut;
  if (!first) {
    return null;
  }
  return first.module === null ? (
    <Notice tone="warning">{C.toolGone}</Notice>
  ) : (
    <Notice tone="warning">
      {C.toolsGone}
      <Reasons>
        {toolsLeftOut.map((lesson, at) => (
          // Two lessons can have one name, and their order never changes.
          <li key={at}>{C.toolLesson(lesson)}</li>
        ))}
      </Reasons>
    </Notice>
  );
}

interface MadeCourseProps extends Pick<ImportedCourse, 'course'> {
  /** What to do with the draft next, and where. Left out: look it over, on its own page. */
  next?: { text: string; label: string; href: string } | undefined;
  /** What of the file is not in the course. */
  children: ReactNode;
}

/** The course is there: what is in it, what is not, and the way to it. */
export function MadeCourse({ course, next, children }: MadeCourseProps): JSX.Element {
  const title = useRef<HTMLHeadingElement>(null);
  // The button that had focus is gone.
  useEffect(() => title.current?.focus(), []);
  return (
    <U.Body>
      <U.Title ref={title} tabIndex={-1}>
        {course.published ? C.publishedTitle : C.doneTitle}
      </U.Title>
      <U.FileName>{course.title}</U.FileName>
      {course.moduleCounts ? <U.Soft>{holdsText(course.moduleCounts)}</U.Soft> : null}
      {course.published ? null : <U.Soft>{next?.text ?? C.review}</U.Soft>}
      {children}
      <div>
        <ActionLink href={next?.href ?? coursePath(course.id)}>
          {next?.label ?? PACKAGE_COPY.toCourse}
          <ArrowRightIcon />
        </ActionLink>
      </div>
    </U.Body>
  );
}

/** What a course file became. */
export const Made = ({ course, toolsLeftOut }: ImportedCourse): JSX.Element => (
  <MadeCourse course={course}>
    <ToolsLeftOut toolsLeftOut={toolsLeftOut} />
  </MadeCourse>
);
