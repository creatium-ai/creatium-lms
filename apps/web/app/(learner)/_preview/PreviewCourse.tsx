'use client';

import { styled } from '@mui/material/styles';
import { useMemo, type ComponentType, type JSX } from 'react';
import type { MyOutline } from '../../_api/my-outline';
import { toCourse } from '../_learning/from-outline';
import type { Course } from '../_learning/model';
import { previewCalls } from './calls';
import { PreviewNote } from './PreviewNote';
import { usePreviewProgress } from './room';

const Root = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  gap: theme.maker.space.md,
}));

interface PreviewCourseProps {
  outline: MyOutline;
  about: string | null;
  /** The course screen of the company's theme. */
  screen: ComponentType<{ course: Course }>;
}

/** A course of several lessons, as its learners see it, with what was done in this tab. */
export function PreviewCourse({ outline, about, screen: Screen }: PreviewCourseProps): JSX.Element {
  const progress = usePreviewProgress();
  const { courseId } = outline;
  const course = useMemo(
    () => toCourse(progress.over(outline), about, previewCalls(progress, courseId)),
    [progress, outline, about, courseId],
  );
  return (
    <Root>
      <PreviewNote courseId={courseId} />
      <Screen course={course} />
    </Root>
  );
}
