'use client';

import type { ContextLaunchResponse } from '@open-lms/contracts';
import { Button, Notice, PlayIcon } from '@open-lms/maker-ui';
import { useCallback, useRef, useState, type JSX, type RefCallback } from 'react';
import { isTransient, type ClientFailure } from '../_client/learner-api';
import { useCalls } from '../_course/calls';
import { Actions, Lines, Panel } from '../_course/CourseView.styles';
import { LessonMark } from '../_course/LessonMark';
import { useLessonFrame, useLessonParts } from '../_course/look';
import type { PlayerProps } from '../_course/players';
import type { LivePlayable, Playable } from '../_course/use-course';
import { frameOrigin } from '../../_ui/frame-policy';
import { useFreshAfterLeaving } from '../../_ui/useFreshAfterLeaving';
import type { PracticeKind } from './messages';
import { PracticeStage } from './PracticeStage';

interface Open {
  launch: ContextLaunchResponse;
  origin: string;
}

type Status = 'idle' | 'starting' | 'failed' | 'unavailable';

const COPY: Readonly<Record<PracticeKind, { title: string; start: string; again: string }>> = {
  coach: { title: 'Talk it through with a coach', start: 'Start coaching', again: 'Talk again' },
  roleplay: { title: 'Practice in a roleplay', start: 'Start roleplay', again: 'Practice again' },
};

// The install has no launch key, or is closed to the outside: the launch is not there to ask.
const NOT_SET_UP = new Set(['launch_unavailable', 'not_found']);
const isNotSetUp = ({ code }: ClientFailure): boolean => NOT_SET_UP.has(code);

/** The launch happens on the learner's press, never while the page is drawn. */
function usePracticeStart({ course, refresh, fail }: LivePlayable) {
  const [open, setOpen] = useState<Open | null>(null);
  const [status, setStatus] = useState<Status>('idle');
  const busy = useRef(false);
  const leaveStale = useFreshAfterLeaving();
  const { launchPractice } = useCalls();
  const courseId = course.course.id;
  const refused = useCallback(
    async (failure: ClientFailure) => {
      if (isNotSetUp(failure)) {
        setStatus('unavailable');
        // A course that has really gone says so here.
        return refresh();
      }
      setStatus(isTransient(failure) ? 'failed' : 'idle');
      return isTransient(failure) ? undefined : fail(failure);
    },
    [refresh, fail],
  );
  const begin = useCallback(async () => {
    if (busy.current) {
      return;
    }
    busy.current = true;
    setStatus('starting');
    const result = await launchPractice(courseId);
    busy.current = false;
    // It has begun, or may have. The answer brings no attempt to show.
    leaveStale();
    if (!result.ok) {
      return refused(result.failure);
    }
    const origin = frameOrigin(result.data.launchUrl, window.location.origin);
    setOpen(origin === null ? null : { launch: result.data, origin });
    setStatus(origin === null ? 'unavailable' : 'idle');
  }, [launchPractice, courseId, refused, leaveStale]);
  const close = useCallback(() => {
    setOpen(null);
    void refresh();
  }, [refresh]);
  return { open, status, begin, close };
}

function Cover({ kind, course, start, picture, focusStart }: CoverProps): JSX.Element {
  const { Picture, practice } = useLessonParts();
  const isFramed = useLessonFrame() !== null;
  const { title, start: first, again } = COPY[kind];
  const { status, begin } = start;
  return (
    <Panel className={practice}>
      {Picture ? (
        <Picture picture={picture} title={course.course.title} />
      ) : (
        <LessonMark course={course} plain={title} />
      )}
      <Lines>
        <p>It opens here on this page and may ask for your microphone and camera.</p>
        {course.state === 'completed' ? null : (
          <p data-more={!isFramed || undefined}>It counts as completed when the session ends.</p>
        )}
      </Lines>
      <Actions>
        <Button
          ref={focusStart}
          size="lg"
          startIcon={Picture ? undefined : <PlayIcon />}
          loading={status === 'starting'}
          onClick={() => void begin()}
        >
          {course.state === 'completed' ? again : first}
        </Button>
      </Actions>
      {status === 'failed' ? <Notice tone="warning">It could not start. Try again.</Notice> : null}
      {status === 'unavailable' ? (
        <Notice tone="info">
          This is not set up here yet. Ask the person who runs your courses.
        </Notice>
      ) : null}
    </Panel>
  );
}

interface CoverProps {
  picture: string;
  kind: PracticeKind;
  course: Playable;
  start: ReturnType<typeof usePracticeStart>;
  focusStart: RefCallback<HTMLButtonElement>;
}

interface PracticePlayerProps extends PlayerProps {
  kind: PracticeKind;
}

function PracticePlayer({ kind, live, paths }: PracticePlayerProps): JSX.Element {
  const start = usePracticeStart(live);
  const { open, close } = start;
  const returning = useRef(false);
  const focusStart = useCallback((button: HTMLButtonElement | null) => {
    if (!button || !returning.current) {
      return;
    }
    returning.current = false;
    if (document.activeElement === document.body) {
      button.focus();
    }
  }, []);
  const closeStage = () => {
    returning.current = true;
    close();
  };
  return open === null ? (
    <Cover
      kind={kind}
      course={live.course}
      start={start}
      picture={live.picture}
      focusStart={focusStart}
    />
  ) : (
    <PracticeStage
      key={open.launch.launchId}
      {...{ kind, live, ...open }}
      signInPath={paths.signInPath}
      onClose={closeStage}
    />
  );
}

export const CoachPlayer = (props: PlayerProps): JSX.Element => (
  <PracticePlayer kind="coach" {...props} />
);
export const RoleplayPlayer = (props: PlayerProps): JSX.Element => (
  <PracticePlayer kind="roleplay" {...props} />
);
