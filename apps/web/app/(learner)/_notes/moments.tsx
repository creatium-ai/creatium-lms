'use client';

import { MAX_NOTE_SECONDS } from '@open-lms/contracts';
import {
  createContext,
  useContext,
  useEffect,
  useEffectEvent,
  useMemo,
  useState,
  type JSX,
  type ReactNode,
  type RefObject,
} from 'react';

/** What a note needs of the video of its lesson. */
export interface VideoMoments {
  /** The second it is at. Null before it was started. */
  now(): number | null;
  goTo(seconds: number): void;
}

interface Held {
  player: VideoMoments | null;
  /** Where the person wanted to go before the video had started. */
  waiting: number | null;
}

interface Moments {
  held: Held;
  hasPlayer: boolean;
  setPlayer(player: VideoMoments | null): void;
}

const Context = createContext<Moments | null>(null);

/** Around a lesson and its notes, so that a note can carry a moment of the video. */
export function NoteMoments({ children }: { children: ReactNode }): JSX.Element {
  const [held] = useState<Held>(() => ({ player: null, waiting: null }));
  const [hasPlayer, setHasPlayer] = useState(false);
  const moments = useMemo<Moments>(
    () => ({
      held,
      hasPlayer,
      setPlayer(player) {
        held.player = player;
        setHasPlayer(player !== null);
      },
    }),
    [held, hasPlayer],
  );
  return <Context value={moments}>{children}</Context>;
}

/** The video of the lesson these notes are about. Null where there is none of ours. */
export function useMoments(): VideoMoments | null {
  const moments = useContext(Context);
  return moments?.hasPlayer
    ? {
        now: () => moments.held.player?.now() ?? null,
        goTo: (seconds) => moments.held.player?.goTo(seconds),
      }
    : null;
}

/** Before the video plays there is no moment to take. A press on one starts it. */
export function useMomentsOfCover(isCover: boolean, begin: () => void): void {
  const moments = useContext(Context);
  const started = useEffectEvent(begin);
  const held = moments?.held;
  const setPlayer = useEffectEvent((player: VideoMoments | null) => moments?.setPlayer(player));
  useEffect(() => {
    if (!isCover || held === undefined) {
      return undefined;
    }
    setPlayer({
      now: () => null,
      goTo(seconds) {
        held.waiting = seconds;
        started();
      },
    });
    return () => setPlayer(null);
  }, [isCover, held]);
}

/** Once the browser knows the video: before that, the player sets the place to go on from. */
function seek(video: HTMLVideoElement, seconds: number): void {
  const go = () => {
    video.currentTime = seconds;
  };
  if (video.readyState >= video.HAVE_METADATA) {
    go();
  } else {
    video.addEventListener('loadedmetadata', go, { once: true });
  }
}

/** Call it after the session of the video: that one goes to the saved place first. */
export function useMomentsOfVideo(video: RefObject<HTMLVideoElement | null>): void {
  const moments = useContext(Context);
  const held = moments?.held;
  const setPlayer = useEffectEvent((player: VideoMoments | null) => moments?.setPlayer(player));
  useEffect(() => {
    const element = video.current;
    if (element === null || held === undefined) {
      return undefined;
    }
    setPlayer({
      now: () =>
        element.readyState >= element.HAVE_METADATA
          ? Math.min(Math.floor(element.currentTime), MAX_NOTE_SECONDS)
          : null,
      goTo(seconds) {
        seek(element, seconds);
        element.focus();
      },
    });
    if (held.waiting !== null) {
      seek(element, held.waiting);
      held.waiting = null;
    }
    return () => setPlayer(null);
  }, [video, held]);
}
