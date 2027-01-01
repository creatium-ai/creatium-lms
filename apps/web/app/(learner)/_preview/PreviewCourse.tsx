'use client';

import { styled } from '@mui/material/styles';
import { useMemo, type ComponentType, type JSX } from 'react';
import type { MyOutline } from '../../_api/my-outline';
import { Earns } from '../_certificates/earns';
import type { LessonCalls } from '../_course/calls';
import { toCourse } from '../_learning/from-outline';
import type { Course } from '../_learning/model';
import { previewCalls } from './calls';
import { PreviewNote } from './PreviewNote';
import { usePreviewProgress } from './room';

/** As wide as the course under it, which stands in the frame of its theme like a learner's. */
const Above = styled('div')(({ theme }) => ({
  width: 'min(100%, var(--course-width, 1200px))',
  marginBottom: theme.maker.space.md,
}));

interface PreviewCourseProps {
  outline: MyOutline;
  about: string | null;
  /** The course screen of the company's theme. */
  screen: ComponentType<{ course: Course; back?: LessonCalls['home'] }>;
}

/** A course of several lessons, as its learners see it, with what was done in this tab. */
export function PreviewCourse({ outline, about, screen: Screen }: PreviewCourseProps): JSX.Element {
  const progress = usePreviewProgress();
  const { courseId } = outline;
  const calls = useMemo(() => previewCalls(progress, courseId), [progress, courseId]);
  const course = useMemo(
    () => toCourse(progress.over(outline), about, calls),
    [progress, outline, about, calls],
  );
  return (
    <>
      <Above>
        <PreviewNote courseId={courseId} />
      </Above>
      <Earns value={false}>
        <Screen course={course} back={calls.home} />
      </Earns>
    </>
  );
}
