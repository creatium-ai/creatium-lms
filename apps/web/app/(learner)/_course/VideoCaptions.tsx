import { CAPTION_LANGUAGES, type Playback } from '@open-lms/contracts';
import type { JSX } from 'react';
import { captionsAddress } from '../_client/learner-api';

/**
 * The captions of an uploaded video, for the button of the browser's own player. None is marked as
 * the one to show, so they stay off unless this person's browser asks for captions.
 */
export function VideoCaptions({ playback }: { playback: Playback | null }): JSX.Element[] {
  const { videoId = '', captions = [] } = playback ?? {};
  return captions.map((language) => (
    <track
      key={`${videoId} ${language}`}
      kind="captions"
      srcLang={language}
      label={CAPTION_LANGUAGES[language].ownName}
      src={captionsAddress(videoId, language)}
    />
  ));
}
