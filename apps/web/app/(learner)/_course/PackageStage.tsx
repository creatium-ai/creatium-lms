'use client';

import { Button, Notice } from '@open-lms/maker-ui';
import { useEffect, useRef, useState, type JSX, type RefObject } from 'react';
import type { PackageOpening } from '../_player/package-launch';
import { ClosePackage } from './ClosePackage';
import { useLessonFrame } from './look';
import { LOADING, STAGE_NOTE } from './package-copy';
import { WithMenu } from './PackageMenu';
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

function StageNote({
  note,
  fullscreenFailed,
}: {
  note: string | null;
  fullscreenFailed: boolean;
}): JSX.Element {
  const say = useWords();
  const warns = fullscreenFailed || (note !== null && WARNINGS.has(note));
  // Each on its own: a preview has other words for some of them, found by the whole sentence.
  const message = [note, fullscreenFailed ? STAGE_NOTE.fullscreen : null]
    .filter((text) => text !== null)
    .map(say)
    .join(' ');
  return (
    <div role="status">
      {message && <Notice tone={warns ? 'warning' : 'info'}>{message}</Notice>}
    </div>
  );
}

interface FullScreenProps {
  frame: RefObject<HTMLIFrameElement | null>;
  setFailed: (failed: boolean) => void;
}

/** Left out where the browser cannot do it, as on an iPhone. */
function FullScreen({ frame, setFailed }: FullScreenProps) {
  const [pending, setPending] = useState(false);
  if (!document.fullscreenEnabled) {
    return null;
  }
  const show = async (): Promise<void> => {
    if (frame.current === null) {
      return;
    }
    setPending(true);
    try {
      await frame.current.requestFullscreen();
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  };
  return (
    <Button variant="secondary" size="lg" loading={pending} onClick={() => void show()}>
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

type PlayedProps = Omit<ContentFrameProps, 'url' | 'mayRecord'> & Pick<OpenPackageProps, 'opening'>;

/** The content itself, with its menu when it is only pages. */
function Played({ opening, ...frame }: PlayedProps): JSX.Element {
  const { url, menu, mayRecord } = opening;
  const shared = { ...frame, mayRecord };
  return menu ? (
    <WithMenu pages={menu}>{(page) => <ContentFrame {...shared} url={page} />}</WithMenu>
  ) : (
    <ContentFrame {...shared} url={url} />
  );
}

/** Somebody who opens the lesson starts inside it, also with the keyboard. */
function useStartInFrame(frame: RefObject<HTMLIFrameElement | null>): void {
  useEffect(() => {
    frame.current?.focus();
    frame.current?.scrollIntoView({ block: 'nearest' });
  }, [frame]);
}

/** Launched content in its frame, with the server's progress under it. */
export function PackageStage({ opening, course, live }: OpenPackageProps): JSX.Element {
  const frame = useRef<HTMLIFrameElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [isFramed, setFramed] = useState(opening.startsInTab !== true);
  const [fullscreenFailed, setFullscreenFailed] = useState(false);
  const framed = useLessonFrame() !== null;
  const { closing, close } = useClosing({ stage, frame }, course);
  const state = useFrameState(frame, opening, course);
  const hasNetwork = useOnline();
  // Nothing in a content package is ever saved, so without a network nothing is lost.
  const online = hasNetwork || opening.menu !== undefined;
  const note = noteOf(state, { online, reports: opening.reports });
  const atRisk = atRiskOf(state, online);
  const { setUnsaved } = course;
  useEffect(() => setUnsaved(() => atRisk !== null), [atRisk, setUnsaved]);
  useWatch({ opening, live, course, close });
  useFrameInViewOnTurn(frame);
  useStartInFrame(frame);
  return (
    <Stage ref={stage} data-package={framed || undefined}>
      <Bar>
        {isFramed && <FullScreen frame={frame} setFailed={setFullscreenFailed} />}
        <ClosePackage closing={closing} atRisk={atRisk} onClose={() => void close('closed')} />
      </Bar>
      <StageNote note={note} fullscreenFailed={fullscreenFailed} />
      <Played
        opening={opening}
        frame={frame}
        title={live.course.course.title}
        loading={note === null && state.wait === 'loading'}
        onLoad={() => {
          setFramed(true);
          state.onLoad();
        }}
      />
      <ProgressBar value={shareOf(live.course)} target={null} />
    </Stage>
  );
}
