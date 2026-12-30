'use client';

import { useMemo, type JSX } from 'react';
import type { MyItem } from '../../_api/my-outline';
import { CallsFrom, type LessonCalls } from '../_course/calls';
import { ItemView, type ItemViewProps } from '../_course/ItemView';
import type { Place } from '../_course/outline-model';
import { previewCalls } from './calls';
import { PreviewNote } from './PreviewNote';
import type { PreviewProgress } from './progress';
import { usePreviewProgress } from './room';
import { AT_CREATIUM, OTHER_SITE } from './words';

function noteFor({ kind, atCreatium, onOtherSite }: MyItem): string | undefined {
  if (atCreatium) {
    return AT_CREATIUM;
  }
  return kind === 'link' || onOtherSite ? OTHER_SITE : undefined;
}

const withNote = (progress: PreviewProgress, courseId: string): LessonCalls => ({
  ...previewCalls(progress, courseId),
  noteOn: ({ item, next }: Place) => (
    <PreviewNote
      courseId={courseId}
      text={noteFor(item)}
      waiting={next?.opensAfter ? next : undefined}
    />
  ),
});

/** One lesson with the learner's own player, which reports to this tab and not to the server. */
export function PreviewLesson({ outline, ...rest }: ItemViewProps): JSX.Element {
  const progress = usePreviewProgress();
  const { courseId } = outline;
  const calls = useMemo(() => withNote(progress, courseId), [progress, courseId]);
  const seen = useMemo(() => progress.over(outline), [progress, outline]);
  return (
    <CallsFrom value={calls}>
      <ItemView outline={seen} {...rest} />
    </CallsFrom>
  );
}
