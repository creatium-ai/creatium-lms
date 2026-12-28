'use client';

import { Button, Notice } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX, type RefObject } from 'react';
import type { PackageOpening } from '../_player/package-launch';
import { ClosePackage } from './ClosePackage';
import { useLessonFrame } from './look';
import { LOADING, STAGE_NOTE } from './package-copy';
import { Bar, Frame, FrameBox, OverFrame } from './Package.styles';
import { ProgressBar } from './ProgressBar';
import {
  atRiskOf,
  useClosing,
  useFrameInViewOnTurn,
  useFrameState,
  type FrameState,
} from './use-frame';
import { shareOf, type LivePlayable } from './use-course';
import type { PackageCourse } from './use-package';
import { useOnline, useWatch } from './use-watch';
import { Stage } from './Video.styles';
import { useWords } from './words';

export interface OpenPackageProps {
  opening: PackageOpening;
  course: PackageCourse;
  live: LivePlayable;
}

// Content runs scripts, keeps data on its own origin and opens windows. It cannot move this page.
const MAY = [
  'allow-scripts',
  'allow-same-origin',
  'allow-forms',
  'allow-modals',
  'allow-popups',
  // Browsers show no PDF in a window that is held to these rules.
  'allow-popups-to-escape-sandbox',
  'allow-downloads',
].join(' ');

const PLAYS = 'fullscreen; autoplay; unload *';

const WARNINGS: ReadonlySet<string> = new Set([
  STAGE_NOTE.offline,
  STAGE_NOTE.offline_untold,
  STAGE_NOTE.too_large,
]);

function noteOf(
  { trouble, wait, finished }: FrameState,
  { online, reports }: { online: boolean; reports: boolean },
): string | null {
  if (finished) {
    return trouble === 'too_large' ? STAGE_NOTE.too_large : STAGE_NOTE.finished;
  }
  if (!online || trouble === 'offline') {
    return reports ? STAGE_NOTE.offline : STAGE_NOTE.offline_untold;
  }
  if (trouble !== null) {
    return STAGE_NOTE[trouble];
  }
  return wait === 'slow' ? STAGE_NOTE.slow : null;
}

function StageNote({ note }: { note: string | null }): JSX.Element {
  const say = useWords();
  const warns = note !== null && WARNINGS.has(note);
  return (
    <div role="status">
      {note === null ? null : <Notice tone={warns ? 'warning' : 'info'}>{say(note)}</Notice>}
    </div>
  );
}

/** Left out where the browser cannot do it, as on an iPhone. */
function FullScreen({ frame }: { frame: RefObject<HTMLIFrameElement | null> }) {
  if (!document.fullscreenEnabled) {
    return null;
  }
  const show = (): void => void frame.current?.requestFullscreen().catch(() => undefined);
  return (
    <Button variant="secondary" size="lg" onClick={show}>
      Full screen
    </Button>
  );
}

interface ContentFrameProps {
  frame: RefObject<HTMLIFrameElement | null>;
  title: string;
  url: string;
  mayRecord: boolean;
  loading: boolean;
  onLoad: () => void;
}

function ContentFrame({
  frame,
  title,
  url,
  mayRecord,
  loading,
  onLoad,
}: ContentFrameProps): JSX.Element {
  const say = useWords();
  return (
    <FrameBox>
      <Frame
        ref={frame}
        title={title}
        src={url}
        sandbox={MAY}
        allow={mayRecord ? `microphone; ${PLAYS}` : PLAYS}
        referrerPolicy="no-referrer"
        onLoad={onLoad}
      />
      <OverFrame role="status">{loading ? <p>{say(LOADING)}</p> : null}</OverFrame>
    </FrameBox>
  );
}

/** Launched content in its frame, with the server's progress under it. */
export function PackageStage({ opening, course, live }: OpenPackageProps): JSX.Element {
  const frame = useRef<HTMLIFrameElement>(null);
  const framed = useLessonFrame() !== null;
  const { closing, close } = useClosing(frame, course);
  const state = useFrameState(frame, opening, course);
  const online = useOnline();
  const note = noteOf(state, { online, reports: opening.reports });
  const atRisk = atRiskOf(state, online);
  const { setUnsaved } = course;
  useEffect(() => setUnsaved(() => atRisk !== null), [atRisk, setUnsaved]);
  useWatch({ opening, live, course, close });
  useFrameInViewOnTurn(frame);
  useEffect(() => {
    frame.current?.focus();
    frame.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  return (
    <Stage data-package={framed || undefined}>
      <Bar>
        <FullScreen frame={frame} />
        <ClosePackage closing={closing} atRisk={atRisk} onClose={() => void close('closed')} />
      </Bar>
      <StageNote note={note} />
      <ContentFrame
        frame={frame}
        title={live.course.course.title}
        url={opening.url}
        mayRecord={opening.mayRecord}
        loading={note === null && state.wait === 'loading'}
        onLoad={state.onLoad}
      />
      <ProgressBar value={shareOf(live.course)} target={null} />
    </Stage>
  );
}
