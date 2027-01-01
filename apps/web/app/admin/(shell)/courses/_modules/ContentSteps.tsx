'use client';

import { Button, ChevronLeftIcon } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import type { JSX, RefObject } from 'react';
import { ActionLink, PageStack } from '../../../_ui/parts';
import { useIsClient } from '../../../../_ui/useIsClient';
import { coursePath, editPath, publishPath } from '../_course/model';
import { NEW_COPY } from '../_new/new-copy';
import { ContentHead } from '../_new/ContentHead';
import { Steps } from '../_new/StepTrail';
import { CONTENT_COPY as C } from './content-copy';
import type { ContentState } from './useContent';

export interface ContentCourse {
  id: string;
  title: string;
  published: boolean;
  inOrder?: boolean;
}

export interface HeaderProps {
  course: ContentCourse;
  at?: RefObject<HTMLHeadingElement | null>;
}

/** Where a draft stands in the three steps of making it. Each step saves before it opens another. */
export function DraftSteps({
  course,
  at,
  go,
}: HeaderProps & Pick<ContentState, 'go'>): JSX.Element {
  const path = { details: editPath(course.id), preview: publishPath(course.id) };
  // Keep one header row so the lesson area gets the spare height of the page.
  return (
    <PageStack>
      <Steps current="content" onGo={(step) => step !== 'content' && void go(path[step])} />
      <ContentHead title={course.title} at={at} />
    </PageStack>
  );
}

type NextProps = { course: ContentCourse } & Pick<
  ContentState,
  'isDirty' | 'isSaving' | 'save' | 'go'
>;

/** A draft goes on to its last step. A live course is saved, which learners see at once. */
export function SaveOrNext({ course, isDirty, isSaving, save, go }: NextProps): JSX.Element {
  // Before the page runs, a press is heard by nobody.
  const isReady = useIsClient();
  // Two buttons, by their keys: a press on one never lands on the other that takes its place.
  return course.published ? (
    <Button key="save" size="lg" loading={isSaving} disabled={!isDirty} onClick={() => void save()}>
      {C.save}
    </Button>
  ) : (
    <Button
      key="next"
      size="lg"
      disabled={!isReady}
      loading={isSaving}
      onClick={() => void go(publishPath(course.id))}
    >
      {NEW_COPY.toPreview}
    </Button>
  );
}

/** Out of the editor: back a step from a draft with nothing to lose, or to the course. */
export function Leave({ course, isDirty }: HeaderProps & { isDirty: boolean }): JSX.Element {
  const router = useRouter();
  if (isDirty || course.published) {
    return <ActionLink href={coursePath(course.id)}>{isDirty ? C.cancel : C.back}</ActionLink>;
  }
  return (
    <Button
      size="lg"
      variant="secondary"
      startIcon={<ChevronLeftIcon />}
      onClick={() => router.push(editPath(course.id))}
    >
      {NEW_COPY.back}
    </Button>
  );
}
