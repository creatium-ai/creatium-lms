'use client';

import { createContext, useContext, useMemo, useState, type JSX } from 'react';
import { CallsFrom, type LessonCalls } from '../_course/calls';
import { ItemView, type ItemViewProps } from '../_course/ItemView';
import type { Place } from '../_course/outline-model';
import { previewCalls } from './calls';
import { PreviewNote } from './PreviewNote';
import type { PreviewProgress } from './progress';
import { usePreviewProgress } from './room';
import { AT_CREATIUM, OTHER_SITE } from './words';

/** The lesson that was opened here and plays from Creatium. Only its launch says so. */
const AtCreatium = createContext<string | null>(null);

function LessonNote({ courseId, item, next }: Place & { courseId: string }): JSX.Element {
  const isAtCreatium = useContext(AtCreatium) === item.id;
  const elsewhere = item.kind === 'link' ? OTHER_SITE : undefined;
  return (
    <PreviewNote
      courseId={courseId}
      text={isAtCreatium ? AT_CREATIUM : elsewhere}
      waiting={next?.opensAfter ? next : undefined}
    />
  );
}

function withNote(
  progress: PreviewProgress,
  courseId: string,
  atCreatium: (itemId: string) => void,
): LessonCalls {
  const calls = previewCalls(progress, courseId);
  return {
    ...calls,
    launchItem: async (id, itemId) => {
      const result = await calls.launchItem(id, itemId);
      // The right to record is only ever given to what Creatium made.
      if (result.ok && result.data.scorm?.mayRecord) {
        atCreatium(itemId);
      }
      return result;
    },
    noteOn: (place) => <LessonNote courseId={courseId} {...place} />,
  };
}

/** One lesson with the learner's own player, which reports to this tab and not to the server. */
export function PreviewLesson({ outline, ...rest }: ItemViewProps): JSX.Element {
  const progress = usePreviewProgress();
  const { courseId } = outline;
  const [atCreatium, setAtCreatium] = useState<string | null>(null);
  const calls = useMemo(
    () => withNote(progress, courseId, setAtCreatium),
    [progress, courseId],
  );
  const seen = useMemo(() => progress.over(outline), [progress, outline]);
  return (
    <AtCreatium value={atCreatium}>
      <CallsFrom value={calls}>
        <ItemView outline={seen} {...rest} />
      </CallsFrom>
    </AtCreatium>
  );
}
