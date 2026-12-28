'use client';

import { Button, ChevronLeftIcon, Notice } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import type { JSX } from 'react';
import type { Course } from '../../../../_api/course-shape';
import { VisuallyHidden } from '../../../_ui/parts';
import { BAR, useArrivalGuard } from '../../../_ui/useDoubleTapGuard';
import { MARK_COPY, STATE_COPY } from '../_copy/courses';
import { LOOK_AGAIN, UNREAD } from '../_copy/reasons';
import type { ModulesView } from '../_modules/load';
import { ExitLink } from '../_new/ExitLink';
import { FinishButtons } from '../_new/FinishButtons';
import * as F from '../_new/frame-styles';
import { NEW_COPY as C, STEP_NAME } from '../_new/new-copy';
import { Steps } from '../_new/StepTrail';
import type { Step } from '../_new/steps';
import {
  contentPath,
  coursePath,
  editPath,
  mainStepOf,
  stateOf,
  type CourseState,
  type MainStep,
} from './model';
import { PublishMessage } from './PublishControl';
import { contentsOf, SavedOutline } from './SavedOutline';
import { usePublish } from './usePublish';

export interface PublishScreenProps {
  course: Course;
  content: ModulesView;
  /** Publishing it was just tried, and did not work. */
  failed: boolean;
  /** It was not published because someone changed its lessons since they were looked at. */
  isChanged?: boolean;
}

/** Where each step of a saved draft is. What a course from before opens is changed with its details. */
function useSteps(id: string, content: ModulesView, isBusy: boolean) {
  const router = useRouter();
  const edit = editPath(id);
  const canChange = content.kind === 'modules' && content.modules.canChange;
  const path: Readonly<Record<Step, string | null>> = {
    details: edit,
    content: canChange ? contentPath(id) : edit,
    preview: null,
  };
  return (step: Step) => {
    const to = path[step];
    if (to && !isBusy) {
      router.push(to);
    }
  };
}

interface ButtonsProps {
  id: string;
  publishing: ReturnType<typeof usePublish>;
  main: MainStep;
  toContent: () => void;
}

/** Back, and leaving it a draft, publishing it or adding what it lacks. */
function PublishButtons({ id, publishing, main, toContent }: ButtonsProps): JSX.Element {
  const router = useRouter();
  const { busy, change } = publishing;
  return (
    <F.Buttons {...{ [BAR]: true }}>
      <F.BackCell>
        <Button
          size="lg"
          variant="secondary"
          disabled={busy}
          startIcon={<ChevronLeftIcon />}
          onClick={toContent}
        >
          <F.BackWord>{C.back}</F.BackWord>
        </Button>
      </F.BackCell>
      <F.NextCell>
        <FinishButtons
          main={main}
          draft={{ disabled: busy, onClick: () => router.push(`${coursePath(id)}?added=1`) }}
          publish={{ loading: busy, onClick: () => void change(true) }}
          content={{ disabled: busy, onClick: toContent }}
        />
      </F.NextCell>
    </F.Buttons>
  );
}

/** What came of publishing it on the page before this one. */
function triedBefore({ failed, isChanged }: PublishScreenProps): string | null {
  if (isChanged) {
    return LOOK_AGAIN;
  }
  return failed ? MARK_COPY.kept : null;
}

/** Why it is not published from here now. Nobody publishes what could not be read. */
function Blocked({ isUnread, state }: { isUnread: boolean; state: CourseState }): JSX.Element {
  return isUnread ? (
    <Notice tone="warning">{UNREAD}</Notice>
  ) : (
    <Notice tone="info">{STATE_COPY[state].meaning}</Notice>
  );
}

/** The last step for a course that is saved as a draft: a look at it, and Publish. */
export function PublishScreen(props: PublishScreenProps): JSX.Element {
  const { course, content } = props;
  const seen = content.kind === 'modules' ? content.modules.revision : undefined;
  const publishing = usePublish(course.id, seen);
  const guard = useArrivalGuard();
  const go = useSteps(course.id, content, publishing.busy);
  const state = stateOf(course, contentsOf(content));
  const isUnread = content.kind === 'problem';
  const main = isUnread ? 'draft' : mainStepOf(state);
  const before = publishing.outcome === null ? triedBefore(props) : null;
  return (
    <F.Frame data-step="preview" onClickCapture={guard}>
      <ExitLink href={`${coursePath(course.id)}?added=1`} />
      <F.StepsCell>
        <Steps current="preview" onGo={go} isEmpty={main === 'content'} />
      </F.StepsCell>
      <F.Body>
        <VisuallyHidden>
          <h1>{STEP_NAME.preview}</h1>
        </VisuallyHidden>
        {before ? <Notice tone="warning">{before}</Notice> : null}
        <PublishMessage outcome={publishing.outcome} state={state} />
        {main === 'publish' ? null : <Blocked isUnread={isUnread} state={state} />}
        <SavedOutline course={course} content={content} />
      </F.Body>
      <PublishButtons {...{ id: course.id, publishing, main }} toContent={() => go('content')} />
    </F.Frame>
  );
}
