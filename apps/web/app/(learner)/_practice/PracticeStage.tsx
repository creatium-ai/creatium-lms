'use client';

import type { ContextLaunchResponse, LaunchResultBody } from '@open-lms/contracts';
import { Button } from '@open-lms/maker-ui';
import { useEffect, useRef, useState, type JSX, type MouseEvent, type RefObject } from 'react';
import { FRAME_NEEDS, FRAME_LIMITS } from '../../_ui/frame-policy';
import { useCloseWarning } from '../../_ui/useCloseWarning';
import type { LivePlayable } from '../_course/use-course';
import { useLessonParts } from '../_course/look';
import { readMessage, startMessage, type PracticeKind } from './messages';
import { Bar, Frame, Outcome, Stage } from './Practice.styles';
import { PracticeTrouble } from './PracticeTrouble';
import { isHeld, type Saving } from './refused-result';
import { useResult, type PracticeResult } from './use-result';

const PERCENT = 100;
export interface PracticeStageProps {
  kind: PracticeKind;
  launch: ContextLaunchResponse;
  /** The origin of the launch address: the only one listened to and spoken to. */
  origin: string;
  live: LivePlayable;
  signInPath: string | null;
  onClose: () => void;
}

interface Listening extends Pick<PracticeStageProps, 'kind' | 'launch' | 'origin'> {
  frame: RefObject<HTMLIFrameElement | null>;
  onFinished: (report: LaunchResultBody) => void;
  onBroken: () => void;
}

/** Only the page we framed is heard, and only while it is still on its own site. */
function isFrom(frame: HTMLIFrameElement | null, origin: string, event: MessageEvent): boolean {
  const inside = frame?.contentWindow ?? null;
  return inside !== null && event.source === inside && event.origin === origin;
}

/** Hands the packet over once the page is ready, and hears when the session is over. */
function usePracticeMessages(listening: Listening): void {
  const { kind, launch, origin, frame, onFinished, onBroken } = listening;
  const { signedPacket, context } = launch;
  useEffect(() => {
    const start = (): void => {
      const message = startMessage(kind, signedPacket, context);
      if (message !== null) {
        frame.current?.contentWindow?.postMessage(message, origin);
      }
    };
    const hear = (event: MessageEvent<unknown>): void => {
      const message = isFrom(frame.current, origin, event) ? readMessage(kind, event.data) : null;
      if (message?.type === 'ready') {
        start();
      } else if (message?.type === 'finished') {
        const { score, skills } = message;
        onFinished({ score, skills });
      } else if (message !== null) {
        onBroken();
      }
    };
    window.addEventListener('message', hear);
    return () => window.removeEventListener('message', hear);
  }, [kind, signedPacket, context, origin, frame, onFinished, onBroken]);
}

const NOT_SAVED = 'Your result is not saved.';
const LINE: Readonly<Record<Saving, string>> = {
  none: 'Your result is saved when the session ends.',
  saving: 'Saving your result…',
  saved: 'Your session is saved.',
  failed: '',
  elsewhere: '',
  signed_out: NOT_SAVED,
  unsure: NOT_SAVED,
  closed: NOT_SAVED,
};

function lineOf({ saving, score }: PracticeResult): string {
  return saving === 'saved' && score !== null
    ? `Your session is saved. Practice score: ${Math.round(score * PERCENT)}%.`
    : LINE[saving];
}

/** Save again unmounts while saving. Restore its focus only if the learner didn't move it. */
function usePracticeRetry({ saving, retry }: PracticeResult) {
  const close = useRef<HTMLButtonElement>(null);
  const again = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);
  function onRetry(event: MouseEvent<HTMLButtonElement>) {
    returnFocus.current = document.activeElement === event.currentTarget;
    retry();
  }
  useEffect(() => {
    if (saving === 'saving') {
      return;
    }
    if (returnFocus.current && document.activeElement === document.body) {
      (again.current ?? close.current)?.focus();
    }
    returnFocus.current = false;
  }, [saving]);
  return { close, again, onRetry };
}

interface FeedbackProps extends Pick<PracticeStageProps, 'signInPath' | 'onClose'> {
  result: PracticeResult;
  broken: boolean;
}

function Feedback({ result, broken, signInPath, onClose }: FeedbackProps): JSX.Element {
  const { close, again, onRetry } = usePracticeRetry(result);
  return (
    <>
      <Bar>
        <Outcome role="status">{lineOf(result)}</Outcome>
        {/* Closing takes "Save again" away, so it waits for an answer, which always comes. */}
        <Button
          ref={close}
          variant="secondary"
          disabled={result.saving === 'saving'}
          onClick={onClose}
        >
          Close
        </Button>
      </Bar>
      <PracticeTrouble saving={result.saving} broken={broken} signInPath={signInPath}>
        <Button ref={again} size="sm" variant="secondary" onClick={onRetry}>
          Save again
        </Button>
      </PracticeTrouble>
    </>
  );
}

/** The coach or roleplay on its own server, inside the course page. */
export function PracticeStage(props: PracticeStageProps): JSX.Element {
  const { kind, launch, origin, live, signInPath, onClose } = props;
  const frame = useRef<HTMLIFrameElement>(null);
  const [broken, setBroken] = useState(false);
  const result = useResult(launch, live);
  const { finish } = result;
  const [onBroken] = useState(() => () => setBroken(true));
  usePracticeMessages({ kind, launch, origin, frame, onFinished: finish, onBroken });
  useCloseWarning(isHeld(result.saving));
  // The button that was pressed has gone: what took its place takes the focus.
  useEffect(() => frame.current?.focus(), []);
  return (
    <Stage className={useLessonParts().stage} data-practice-stage="">
      <Frame
        ref={frame}
        src={launch.launchUrl}
        title={live.course.course.title}
        allow={FRAME_NEEDS}
        sandbox={FRAME_LIMITS}
        referrerPolicy="origin"
        allowFullScreen
      />
      <Feedback {...{ result, broken, signInPath, onClose }} />
    </Stage>
  );
}
