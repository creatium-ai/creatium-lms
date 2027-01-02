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

interface Named {
  module: string | null;
  title: string;
}

function LessonNotice({ text, lessons }: { text: string; lessons: readonly Named[] }): JSX.Element {
  return (
    <Notice tone="warning">
      {text}
      <Reasons>
        {lessons.map((lesson, at) => (
          // Two lessons can have one name, and their order never changes.
          <li key={at}>{C.toolLesson(lesson)}</li>
        ))}
      </Reasons>
    </Notice>
  );
}

interface ToolsLeftOutProps extends Pick<ImportedCourse, 'toolsLeftOut'> {
  /** What is said of a course that was one tool, and of lessons that open one. */
  words?: { course: string; lessons: string };
}
const MADE = { course: C.toolGone, lessons: C.toolsGone };

/** The lessons that opened a tool, by name, so that someone can add them again. */
export function ToolsLeftOut({
  toolsLeftOut,
  words = MADE,
}: ToolsLeftOutProps): JSX.Element | null {
  const [first] = toolsLeftOut;
  if (!first) {
    return null;
  }
  return first.module === null ? (
    <Notice tone="warning">{words.course}</Notice>
  ) : (
    <LessonNotice text={words.lessons} lessons={toolsLeftOut} />
  );
}

/** The sessions whose dates came without their meeting room. */
export const RoomsLeftOut = ({
  roomsLeftOut = [],
}: Pick<ImportedCourse, 'roomsLeftOut'>): JSX.Element | null =>
  roomsLeftOut.length > 0 ? <LessonNotice text={C.roomsGone} lessons={roomsLeftOut} /> : null;

interface MadeCourseProps extends Pick<ImportedCourse, 'course'> {
  /** What of the file is not in the course. */
  children: ReactNode;
}

/** The course is there: what is in it, what is not, and the way to it. */
export function MadeCourse({ course, children }: MadeCourseProps): JSX.Element {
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
      {course.published ? null : <U.Soft>{C.review}</U.Soft>}
      {children}
      <div>
        <ActionLink href={coursePath(course.id)}>
          {PACKAGE_COPY.toCourse}
          <ArrowRightIcon />
        </ActionLink>
      </div>
    </U.Body>
  );
}

/** What a course file became. Only such a file can have lessons that were for some people. */
export const Made = ({ course, toolsLeftOut, roomsLeftOut }: ImportedCourse): JSX.Element => (
  <MadeCourse course={course}>
    <U.Soft>{C.forEveryone}</U.Soft>
    <ToolsLeftOut toolsLeftOut={toolsLeftOut} />
    <RoomsLeftOut roomsLeftOut={roomsLeftOut} />
  </MadeCourse>
);
