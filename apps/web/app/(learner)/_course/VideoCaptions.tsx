import { CAPTION_LANGUAGES, type Playback } from '@open-lms/contracts';
import { useCallback, useLayoutEffect, useRef, useState, type JSX } from 'react';
import { useCalls } from './calls';

function versioned(address: string, savedAt?: string): string {
  if (!savedAt) {
    return address;
  }
  return `${address}${address.includes('?') ? '&' : '?'}v=${encodeURIComponent(savedAt)}`;
}

/**
 * The captions of an uploaded video, for the button of the browser's own player. None is marked as
 * the one to show, so they stay off unless this person's browser asks for captions.
 */
export function VideoCaptions({ playback }: { playback: Playback | null }): JSX.Element[] {
  const { captionsAddress } = useCalls();
  if (playback === null) {
    return [];
  }
  const { videoId, captions = [] } = playback;
  return captions.map((language) => (
    <track
      key={`${videoId} ${language}`}
      kind="captions"
      srcLang={language}
      label={CAPTION_LANGUAGES[language].ownName}
      src={versioned(captionsAddress(playback, language), playback.captionSavedAt?.[language])}
    />
  ));
}

const showing = (tracks: HTMLTrackElement[]) =>
  tracks.find(({ track }) => track.mode === 'showing');

/** Renewing either the tracks or their cues can remove the focused transcript control. */
export function useCaptionState<T>(player: HTMLVideoElement, initial: () => T) {
  const [value, setValue] = useState(initial);
  const focus = useRef<Element | null>(null);
  const update = useCallback((next: T) => {
    focus.current = document.activeElement;
    setValue(next);
  }, []);
  useLayoutEffect(() => {
    if (focus.current && !focus.current.isConnected && document.activeElement === document.body) {
      player.focus({ preventScroll: true });
    }
    focus.current = null;
  }, [player, value]);
  return [value, update] as const;
}

function useTracks(player: HTMLVideoElement) {
  const [tracks, setTracks] = useCaptionState(player, () => [...player.querySelectorAll('track')]);
  const [selected, select] = useState(() => showing(tracks) ?? tracks[0]);

  // Renewal can add or remove track nodes while the transcript stays open.
  useLayoutEffect(() => {
    const observer = new MutationObserver(() => {
      const next = [...player.querySelectorAll('track')];
      setTracks(next);
      select((current) =>
        current && next.includes(current) ? current : (showing(next) ?? next[0]),
      );
    });
    observer.observe(player, { childList: true });
    return () => observer.disconnect();
  }, [player, setTracks]);

  return { tracks, selected, select };
}

/** Read the browser's selected captions, or load one track silently when captions are off. */
export function useCaptionTrack(player: HTMLVideoElement) {
  const { tracks, selected, select } = useTracks(player);
  // Enable a cached track before the transcript reads its cues. Disabled tracks hide them.
  useLayoutEffect(() => {
    if (!selected) {
      return;
    }
    function followPlayer() {
      const visible = showing(tracks);
      if (visible) {
        select(visible);
      } else if (selected?.track.mode === 'disabled') {
        selected.track.mode = 'hidden';
      }
    }
    followPlayer();
    player.textTracks.addEventListener('change', followPlayer);
    return () => {
      player.textTracks.removeEventListener('change', followPlayer);
      if (selected.track.mode === 'hidden') {
        selected.track.mode = 'disabled';
      }
    };
  }, [player, selected, tracks, select]);

  function choose(language: string) {
    const next = tracks.find((item) => item.srclang === language);
    const visible = showing(tracks);
    if (next && visible) {
      visible.track.mode = 'disabled';
      next.track.mode = 'showing';
    }
    select(next);
  }

  return { tracks, selected, choose };
}
