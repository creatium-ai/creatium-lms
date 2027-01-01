'use client';

import type { AttemptProgress } from '@open-lms/contracts';
import { Button, Notice } from '@open-lms/maker-ui';
import { useCallback, useEffect, useRef, useState, type FormEvent, type JSX } from 'react';
import { pageLms } from '../../_lms/page-lms';
import { forLms } from '../../_lms/page-param';
import { useFreshAfterLeaving } from '../../_ui/useFreshAfterLeaving';
import { VisuallyHidden } from '../../admin/_ui/parts';
import { isTransient, type ClientResult } from '../_client/learner-api';
import { useCalls } from './calls';
import { Actions, Lines, Panel, Quiet } from './CourseView.styles';
import { LessonMark } from './LessonMark';
import { Under, useLessonFrame } from './look';
import { afterLostConfirmation } from './midway';
import type { PlayerProps } from './players';
import type { LivePlayable, Playable } from './use-course';
import { useWords } from './words';

// The launch runs on the web server as the new tab opens; these reads pick up what it changed.
const READ_AFTER_MS = [1000, 3000, 8000];
const PRESS_LOCK_MS = 2000;
// The opener must not be reachable from the other site. No `noreferrer`: it makes the browser
// send `Origin: null`, which the same-origin check refuses; the redirect withholds the referrer.
// React's form type has no `rel` yet.
const NEW_TAB = { target: '_blank', rel: 'noopener' };

const RULE_LINE: Readonly<Record<string, string>> = {
  on_open: 'It counts as completed once you open it.',
  on_confirm: 'When you are done, come back here and choose I have finished.',
};

function ruleLine(course: Playable): string {
  return course.state === 'completed'
    ? 'You can open it again whenever you like.'
    : (RULE_LINE[course.course.completion?.rule ?? ''] ?? '');
}

/** True once the server shows what the open changed: an attempt, or the completion on open. */
function settled(course: Playable): boolean {
  const onOpen = course.course.completion?.rule === 'on_open';
  return onOpen ? course.state === 'completed' : course.state !== 'not_started';
}

/** After a press on "Open the page": one tab per press, then watch for the server's word. */
function useOpening(live: LivePlayable): { opened: boolean; onSubmit: (event: FormEvent) => void } {
  const [opened, setOpened] = useState(false);
  const locked = useRef(false);
  const watching = opened && !settled(live.course);
  useEffect(() => {
    if (!watching) {
      return undefined;
    }
    const read = (): void => void live.refresh();
    const onVisible = (): void => (document.visibilityState === 'visible' ? read() : undefined);
    const timers = READ_AFTER_MS.map((ms) => window.setTimeout(read, ms));
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    window.addEventListener('online', onVisible);
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
      window.removeEventListener('online', onVisible);
    };
  }, [watching, live.refresh]);
  const { sentTo } = useCalls();
  const lesson = live.course.course;
  const leaveStale = useFreshAfterLeaving();
  const onSubmit = useCallback(
    (event: FormEvent) => {
      if (locked.current) {
        event.preventDefault();
        return;
      }
      locked.current = true;
      window.setTimeout(() => (locked.current = false), PRESS_LOCK_MS);
      setOpened(true);
      sentTo?.(lesson);
      // Left before the next read, nothing here would hear that it has begun.
      leaveStale();
    },
    [leaveStale, sentTo, lesson],
  );
  return { opened, onSubmit };
}

type Finish = { status: 'idle' | 'pending' | 'failed'; run: () => void };

/** Takes the answer to a confirmation. False when it was not saved, as far as anybody knows. */
/** The course has moved on: it is completed, or was begun again for a new certificate. */
const READ_AGAIN: readonly string[] = ['conflict', 'launch_superseded'];

function useSettled({ took, fail, refresh, read }: LivePlayable) {
  const leaveStale = useFreshAfterLeaving();
  return useCallback(
    async (result: ClientResult<AttemptProgress>): Promise<boolean> => {
      if (result.ok) {
        took(result.data);
        return true;
      }
      if (READ_AGAIN.includes(result.failure.code)) {
        await refresh();
        return true;
      }
      if (!isTransient(result.failure)) {
        fail(result.failure);
        return true;
      }
      // It may be saved all the same, with only the answer lost.
      const now = await read();
      const refused = afterLostConfirmation(now);
      if (refused) {
        fail({ ...refused, refreshOnLeave: true });
        return true;
      }
      const attempt = now.ok ? now.data.attempt : null;
      if (attempt?.completedAt) {
        took(attempt);
        return true;
      }
      leaveStale();
      return false;
    },
    [took, fail, refresh, read, leaveStale],
  );
}

/** "I have finished": one confirmation at a time; the completion is the server's answer. */
export function useFinish(live: LivePlayable): Finish {
  const [status, setStatus] = useState<Finish['status']>('idle');
  const { confirmFinished } = useCalls();
  const busy = useRef(false);
  const attemptId = live.course.attempt?.attemptId;
  const settled = useSettled(live);
  const run = useCallback(() => {
    if (busy.current || attemptId === undefined) {
      return;
    }
    busy.current = true;
    setStatus('pending');
    void confirmFinished(attemptId).then(async (result) => {
      const isSettled = await settled(result);
      busy.current = false;
      setStatus(isSettled ? 'idle' : 'failed');
    });
  }, [confirmFinished, attemptId, settled]);
  return { status, run };
}

function OpenForm(props: {
  live: LivePlayable;
  primary: boolean;
  focusOpen: boolean;
  onSubmit: (event: FormEvent) => void;
}) {
  const { live, primary, focusOpen, onSubmit } = props;
  const { openAddress } = useCalls();
  const again = live.course.state !== 'not_started';
  // A form sends no header of ours, so its address names the LMS. Known once the page has begun.
  const [lms, setLms] = useState<string | null>(null);
  useEffect(() => setLms(pageLms()), []);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (focusOpen && document.activeElement === document.body) {
      button.current?.focus();
    }
  }, [focusOpen]);
  const address = forLms(openAddress(live.at), lms);
  return (
    <form method="post" action={address} onSubmit={onSubmit} {...NEW_TAB}>
      <Button ref={button} type="submit" size="lg" variant={primary ? 'primary' : 'secondary'}>
        {again ? 'Open the page again' : 'Open the page'}
        <VisuallyHidden> (opens in a new tab)</VisuallyHidden>
      </Button>
    </form>
  );
}

type LinkPlayerProps = PlayerProps & { focusOpen?: boolean };

/** A course that is a page on another site. It opens in a new tab. */
export function LinkPlayer({ live, focusOpen = false }: LinkPlayerProps): JSX.Element {
  const say = useWords();
  const isFramed = useLessonFrame() !== null;
  const { course } = live;
  const opening = useOpening(live);
  const finish = useFinish(live);
  const host = course.course.linkHost;
  const canFinish =
    course.course.completion?.rule === 'on_confirm' && course.state === 'in_progress';
  return (
    <Panel>
      <LessonMark course={course} plain={say('This course is a page on another site')} />
      <Lines>
        <p>It opens in a new tab{host === null ? '' : ` at ${host}`}.</p>
        <p data-more={!isFramed || undefined}>{ruleLine(course)}</p>
      </Lines>
      <Actions>
        <OpenForm
          live={live}
          primary={!canFinish}
          focusOpen={focusOpen}
          onSubmit={opening.onSubmit}
        />
        {canFinish ? (
          <Under>
            <Button size="lg" loading={finish.status === 'pending'} onClick={finish.run}>
              I have finished
            </Button>
          </Under>
        ) : null}
      </Actions>
      <Quiet role="status">{opening.opened ? 'The page is opening in a new tab.' : ''}</Quiet>
      {finish.status === 'failed' ? (
        <Notice tone="warning">That did not save. Try again.</Notice>
      ) : null}
    </Panel>
  );
}
