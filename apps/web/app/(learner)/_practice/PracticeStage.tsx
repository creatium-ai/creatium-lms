'use client';

import type { ContextLaunchResponse, LaunchResultBody } from '@open-lms/contracts';
import { Button, Notice } from '@open-lms/maker-ui';
import { useEffect, useRef, useState, type JSX, type RefObject } from 'react';
import type { LivePlayable } from '../_course/use-course';
import { readMessage, startMessage, type PracticeKind } from './messages';
import { Bar, Frame, Outcome, Stage } from './Practice.styles';
import { useResult, type PracticeResult } from './use-result';

const PERCENT = 100;
/** What a page framed here may use. */
export const FRAME_PLAYS = 'autoplay; fullscreen';
export const FRAME_NEEDS = `microphone; camera; ${FRAME_PLAYS}; display-capture`;
// It runs its own site with its own sign-in, but cannot move this page to another address.
export const FRAME_LIMITS =
  'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads allow-presentation';

export interface PracticeStageProps {
  kind: PracticeKind;
  launch: ContextLaunchResponse;
  /** The origin of the launch address: the only one listened to and spoken to. */
  origin: string;
  live: LivePlayable;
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

const LINE: Readonly<Record<PracticeResult['saving'], string>> = {
  none: 'Your result is saved when the session ends.',
  saving: 'Saving your result…',
  saved: 'Your session is saved.',
  failed: '',
  elsewhere: '',
};

function lineOf({ saving, score }: PracticeResult): string {
  return saving === 'saved' && score !== null
    ? `Your session is saved. Practice score: ${Math.round(score * PERCENT)}%.`
    : LINE[saving];
}

function Trouble({ result, broken }: { result: PracticeResult; broken: boolean }) {
  if (result.saving === 'failed') {
    return (
      <Notice tone="warning">
        Your result did not save.{' '}
        <Button size="sm" variant="secondary" onClick={result.retry}>
          Save again
        </Button>
      </Notice>
    );
  }
  if (result.saving === 'elsewhere') {
    return (
      <Notice tone="info">
        This course was opened again somewhere else, so this session was not saved.
      </Notice>
    );
  }
  return broken && result.saving === 'none' ? (
    <Notice tone="warning">
      The session ended early and was not saved. Close it to try again.
    </Notice>
  ) : null;
}

/** The coach or roleplay on its own server, inside the course page. */
export function PracticeStage(props: PracticeStageProps): JSX.Element {
  const { kind, launch, origin, live, onClose } = props;
  const frame = useRef<HTMLIFrameElement>(null);
  const [broken, setBroken] = useState(false);
  const result = useResult(launch, live);
  const { finish } = result;
  const [onBroken] = useState(() => () => setBroken(true));
  usePracticeMessages({ kind, launch, origin, frame, onFinished: finish, onBroken });
  // The button that was pressed has gone: what took its place takes the focus.
  useEffect(() => frame.current?.focus(), []);
  return (
    <Stage>
      <Frame
        ref={frame}
        src={launch.launchUrl}
        title={live.course.course.title}
        allow={FRAME_NEEDS}
        sandbox={FRAME_LIMITS}
        referrerPolicy="origin"
        allowFullScreen
      />
      <Bar>
        <Outcome role="status">{lineOf(result)}</Outcome>
        {/* Closing takes "Save again" away, so it waits for an answer, which always comes. */}
        <Button variant="secondary" disabled={result.saving === 'saving'} onClick={onClose}>
          Close
        </Button>
      </Bar>
      <Trouble result={result} broken={broken} />
    </Stage>
  );
}
