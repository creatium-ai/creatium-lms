'use client';

import type { LaunchResponse } from '@open-lms/contracts';
import { Notice } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useEffectEvent, useRef, useState, type JSX } from 'react';
import { isTransient, type ClientResult } from '../_client/learner-api';
import { launchAlone } from '../_player/launch-alone';
import type { Stopped } from '../_player/reporter';
import { useMomentsOfCover } from '../_notes/moments';
import { useLessonFrame } from './look';
import { takePress } from './opened-by-press';
import { PlainVideoCover } from './PlainVideoCover';
import type { PlayerProps } from './players';
import type { LivePlayable } from './use-course';
import { Focused } from './Focused';
import { Stage } from './Video.styles';
import { VideoCover } from './VideoCover';
import { VideoStage, type VideoLaunch } from './VideoStage';
import { useWords } from './words';

type CoverNote = 'taken_over' | 'elsewhere';

interface StartState {
  /** The launch being played; null while the cover shows. */
  launch: VideoLaunch | null;
  /** Counts launches, so each one gets a player of its own. */
  run: number;
  status: 'idle' | 'starting' | 'failed';
  /** Why the player went back to its cover. */
  note: CoverNote | null;
  /** Time that was played there had not reached the server. */
  unsaved?: boolean;
}

const COVER: StartState = { launch: null, run: 0, status: 'idle', note: null };

const isVideo = (launched: LaunchResponse): launched is VideoLaunch =>
  launched.content.kind === 'video';

function afterLaunch(now: StartState, result: ClientResult<LaunchResponse>): StartState {
  if (!result.ok) {
    return { ...now, status: isTransient(result.failure) ? 'failed' : 'idle' };
  }
  return {
    ...now,
    status: 'idle',
    launch: isVideo(result.data) ? result.data : null,
    run: now.run + 1,
  };
}

/** The launch happens on the learner's press, never because a page was drawn. */
function useVideoStart(live: LivePlayable) {
  const router = useRouter();
  const [state, setState] = useState(COVER);
  const busy = useRef(false);
  const conflicts = useRef(0);
  const { at, launch, took, fail, refresh } = live;
  const begin = useCallback(async () => {
    if (busy.current) {
      return;
    }
    busy.current = true;
    setState((now) => ({ ...now, launch: null, status: 'starting', note: null }));
    // A launch makes the server count from a new player, so a tab still playing saves first.
    const result = await launchAlone(at, launch);
    busy.current = false;
    setState((now) => afterLaunch(now, result));
    if (!result.ok) {
      return isTransient(result.failure) ? undefined : fail(result.failure);
    }
    return isVideo(result.data) ? took(result.data.attempt) : router.refresh();
  }, [at, launch, fail, took, router]);
  const takenOver = useCallback(() => setState({ ...COVER, note: 'taken_over' }), []);
  const superseded = useCallback(
    ({ unsaved }: Stopped) => {
      setState({ ...COVER, note: 'elsewhere', unsaved });
      void refresh();
    },
    [refresh],
  );
  const changed = useCallback(
    (stopped: Stopped) => {
      conflicts.current += 1;
      // The course changed under the player: one fresh launch settles it, a second is a fault.
      return conflicts.current > 1 ? fail(stopped) : void begin();
    },
    [begin, fail],
  );
  return { state, begin, takenOver, superseded, changed };
}

type Start = ReturnType<typeof useVideoStart>;

/**
 * In a frame, the press that opened the lesson is the press that plays it. After Back, Forward or
 * a reload there was none: the lesson waits for one, and so launches nothing by itself.
 */
function useStartsAsItOpens({ begin }: Start): void {
  const isFramed = useLessonFrame() !== null;
  const open = useEffectEvent(() => {
    if (isFramed && takePress()) {
      void begin();
    }
  });
  useEffect(() => open(), []);
}

function Cover({ live, start }: { live: LivePlayable; start: Start }): JSX.Element {
  const { status, note, unsaved } = start.state;
  const Picture = useLessonFrame() === null ? VideoCover : PlainVideoCover;
  return (
    <Stage>
      <Picture
        live={live}
        label={note === 'elsewhere' ? 'Continue here' : undefined}
        starting={status === 'starting'}
        onPlay={() => void start.begin()}
      />
      <CoverNoteText note={note} unsaved={unsaved} />
      <div role="status">
        {status === 'failed' ? (
          <Notice tone="warning">The video could not start. Try again.</Notice>
        ) : null}
      </div>
    </Stage>
  );
}

function CoverNoteText({ note, unsaved }: Pick<StartState, 'note' | 'unsaved'>) {
  const say = useWords();
  if (note === 'taken_over') {
    return <Notice tone="info">{say('This course carried on in another tab.')}</Notice>;
  }
  // The video the learner was watching has gone: the note takes its place and its focus.
  return note === 'elsewhere' ? (
    <Focused>
      <Notice tone={unsaved ? 'warning' : 'info'}>
        {say('This course was opened again somewhere else, so time here is no longer counted.')}
        {unsaved ? ' Your latest time here may not have been counted.' : null}
      </Notice>
    </Focused>
  ) : null;
}

/** A video course: a cover until the learner starts it, then the browser's own player. */
export function VideoPlayer({ live, paths }: PlayerProps): JSX.Element {
  const start = useVideoStart(live);
  useStartsAsItOpens(start);
  const { launch: launched, run } = start.state;
  useMomentsOfCover(launched === null, () => void start.begin());
  if (launched === null) {
    return <Cover live={live} start={start} />;
  }
  return (
    <VideoStage
      key={run}
      launch={launched}
      live={live}
      paths={paths}
      onTakenOver={start.takenOver}
      onConflict={start.changed}
      onSuperseded={start.superseded}
    />
  );
}
