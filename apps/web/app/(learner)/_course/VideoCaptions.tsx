import { CAPTION_LANGUAGES, type Playback } from '@open-lms/contracts';
import { useLayoutEffect, useState, type JSX } from 'react';
import { useCalls } from './calls';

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
      src={captionsAddress(playback, language)}
    />
  ));
}

const showing = (tracks: HTMLTrackElement[]) =>
  tracks.find(({ track }) => track.mode === 'showing');

/** Read the browser's selected captions, or load one track silently when captions are off. */
export function useCaptionTrack(player: HTMLVideoElement) {
  const [tracks] = useState(() => [...player.querySelectorAll('track')]);
  const [selected, select] = useState(() => showing(tracks) ?? tracks[0]);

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
  }, [player, selected, tracks]);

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
