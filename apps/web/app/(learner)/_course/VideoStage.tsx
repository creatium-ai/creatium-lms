'use client';

import type { CourseContent, LaunchResponse } from '@open-lms/contracts';
import { useRouter } from 'next/navigation';
import { useEffect, useEffectEvent, useRef, useState, type JSX, type RefObject } from 'react';
import { refreshAfterChange } from '../../_update/old-page';
import { shareSoFar } from '../../admin/_ui/percent';
import type { AuthPaths } from '../../admin/_ui/StateActions';
import { UNAUTHENTICATED, type ReporterView, type Stopped } from '../_player/reporter';
import { guardPlayback, openTabChannel } from '../_player/takeover';
import { startVideoSession, type SessionFlags, type VideoSession } from '../_player/video-session';
import { useCalls, type LessonCalls } from './calls';
import { Quiet } from './CourseView.styles';
import { ProgressBar } from './ProgressBar';
import type { LivePlayable } from './use-course';
import { useInViewOnTurn } from './use-in-view-on-turn';
import { Stage, Video } from './Video.styles';
import { VideoCaptions } from './VideoCaptions';
import { Notes } from './VideoNotes';
import { VideoTranscript } from './VideoTranscript';
import { Trouble } from './VideoTrouble';

export type VideoLaunch = LaunchResponse & {
  content: Extract<CourseContent, { kind: 'video' }>;
};

export interface VideoStageProps {
  launch: VideoLaunch;
  live: LivePlayable;
  paths: AuthPaths;
  /** Another tab launched this course: this player has saved and must go. */
  onTakenOver: () => void;
  /** The server says the course changed under the player. */
  onConflict: (stopped: Stopped) => void;
  /** The course was launched again, here or on another device: this player no longer counts. */
  onSuperseded: (stopped: Stopped) => void;
}

type VideoRef = RefObject<HTMLVideoElement | null>;

const SUPERSEDED = 'launch_superseded';
const NO_FLAGS: SessionFlags = {
  ended: false,
  fast: false,
  slow: false,
  broken: null,
  refused: null,
  replacedBy: null,
};

/** The flags with `next` laid over them; the same object when nothing changed. */
function merged(now: SessionFlags, next: Partial<SessionFlags>): SessionFlags {
  const after = { ...now, ...next };
  const same = (Object.keys(after) as (keyof SessionFlags)[]).every(
    (key) => after[key] === now[key],
  );
  return same ? now : after;
}

async function serverTotal(read: LivePlayable['read']): Promise<number | null> {
  const result = await read();
  return result.ok ? (result.data.attempt?.timeSpentSeconds ?? null) : null;
}

/** While this tab plays, a tab about to launch the same course makes it save and let go. */
function guardTab(at: string, session: VideoSession, onTakenOver: () => void): () => void {
  const channel = openTabChannel(at);
  if (channel === null) {
    return () => undefined;
  }
  const stop = guardPlayback(channel, async () => {
    await session.release();
    onTakenOver();
  });
  return () => {
    stop();
    channel.close();
  };
}

type View = [ReporterView, (view: ReporterView) => void];

/**
 * Acts on each answer: the course takes the server's word, and a refusal ends the player,
 * whether it came for a report or for the uploaded video itself.
 */
function useAnswers(
  video: VideoRef,
  props: VideoStageProps,
  refused: RefObject<boolean>,
  noVideo: Stopped | null,
): View {
  const { launch, live, onConflict, onSuperseded } = props;
  const [view, setView] = useState<ReporterView>(() => ({
    server: launch.attempt,
    retrying: false,
    waiting: false,
    stopped: null,
  }));
  const relaunched = useRef(false);
  const settle = useEffectEvent((stopped: Stopped | null) => {
    if (stopped === null) {
      return;
    }
    if (stopped.code === UNAUTHENTICATED) {
      video.current?.pause();
    } else if (stopped.code === 'conflict') {
      // A report and the video can both be told: that is one change, not two.
      if (!relaunched.current) {
        relaunched.current = true;
        onConflict(stopped);
      }
    } else if (stopped.code === SUPERSEDED) {
      onSuperseded(stopped);
    } else {
      refused.current = true;
      live.fail(stopped);
    }
  });
  const took = useEffectEvent(live.took);
  useEffect(() => {
    took(view.server);
    settle(view.stopped);
  }, [view]);
  useEffect(() => settle(noVideo), [noVideo]);
  return [view, setView];
}

function useStage(video: VideoRef, props: VideoStageProps) {
  const { launch, live, onTakenOver } = props;
  const router = useRouter();
  const calls = useCalls();
  const session = useRef<VideoSession | null>(null);
  const refused = useRef(false);
  const [flags, setFlags] = useState(NO_FLAGS);
  const [view, setView] = useAnswers(video, props, refused, flags.refused);
  const takenOver = useEffectEvent(onTakenOver);
  const total = useEffectEvent(() => serverTotal(live.read));
  useInViewOnTurn(video);
  // Once the last stretch is saved, My courses and the pages kept for Back are fetched anew.
  // Not after a refusal: its message says the progress is kept, and a fresh page would replace it.
  const pagesAreStale = useEffectEvent(() =>
    refused.current ? undefined : refreshAfterChange(router),
  );
  useEffect(() => {
    const element = video.current;
    if (element === null) {
      return undefined;
    }
    element.focus();
    const started = startVideoSession(element, launch, {
      calls,
      show: setView,
      flag: (next) => setFlags((now) => merged(now, next)),
      serverTotal: () => total(),
    });
    session.current = started;
    const stopGuard = guardTab(live.at, started, takenOver);
    return () => {
      stopGuard();
      session.current = null;
      void started.dispose().finally(pagesAreStale);
    };
  }, [video, launch, live.at, setView, calls]);
  const reload = () => {
    session.current?.reload();
    video.current?.focus();
  };
  return { view, flags, session, reload };
}

/** Only the first address of an uploaded video: the session moves the player to the next ones. */
const firstAddress = (
  { content, playback }: VideoLaunch,
  { mediaAddress }: LessonCalls,
): string | undefined => content.url ?? (playback ? mediaAddress(playback) : undefined);

/** A launched video in the browser's own player, with the server's progress under it. */
export function VideoStage(props: VideoStageProps): JSX.Element {
  const { launch, live, paths } = props;
  const calls = useCalls();
  const video = useRef<HTMLVideoElement>(null);
  const { view, flags, session, reload } = useStage(video, props);
  const playback = flags.replacedBy ?? launch.playback;
  const cannotPlay = flags.broken === 'cannot_play';
  const done = live.course.state === 'completed';
  const target = done ? null : launch.content.completionPercent;
  return (
    <Stage>
      <Trouble
        stopped={view.stopped ?? flags.refused}
        cannotPlay={cannotPlay}
        url={launch.content.url}
        paths={paths}
        video={video}
        onResume={() => session.current?.resume()}
        onReload={reload}
      />
      <Video
        ref={video}
        hidden={cannotPlay}
        controls
        playsInline
        preload="metadata"
        src={firstAddress(launch, calls)}
        tabIndex={0}
        aria-label={live.course.course.title}
      >
        <VideoCaptions playback={playback} />
      </Video>
      <Notes flags={flags} view={view} url={launch.content.url} done={done} onReload={reload} />
      <ProgressBar value={done ? 1 : shareSoFar(view.server.progress)} target={target} />
      {playback?.captions?.length ? <VideoTranscript key={playback.videoId} video={video} /> : null}
      <Quiet aria-live="polite">{view.retrying ? 'Not saved yet. Trying again.' : ''}</Quiet>
    </Stage>
  );
}
