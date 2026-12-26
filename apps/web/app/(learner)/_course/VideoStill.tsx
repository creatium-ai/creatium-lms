'use client';

import { useEffect, useRef, useState, type JSX } from 'react';
import type { LivePlayable } from './use-course';
import { CoursePicture, Still } from './VideoCover.styles';

type Frame = 'waiting' | 'shown' | 'none';

// The very first frame is often black, and one far in may give something away.
const PART_IN = 10;
const LATEST_SECONDS = 10;
const UNKNOWN_LENGTH_AT = 1;

const momentOf = (length: number | null): number =>
  length === null ? UNKNOWN_LENGTH_AT : Math.min(length / PART_IN, LATEST_SECONDS);

/** `at`: the course, or the lesson in its course. */
const addressOf = (at: string, length: number | null): string =>
  `/learner-api/media/courses/${at}/preview#t=${momentOf(length)}`;

/** A file can hold sound alone, and a browser may not play its kind: then there is no frame. */
function frameOf(video: HTMLVideoElement): Frame {
  if (video.error) {
    return 'none';
  }
  if (video.readyState < video.HAVE_CURRENT_DATA) {
    return 'waiting';
  }
  return video.videoWidth > 0 ? 'shown' : 'none';
}

function useFrame() {
  const video = useRef<HTMLVideoElement>(null);
  const [frame, setFrame] = useState<Frame>('waiting');
  useEffect(() => {
    const element = video.current;
    if (element === null) {
      return undefined;
    }
    const look = (): void => setFrame(frameOf(element));
    // It may have come, or failed, before the page was ready to listen.
    look();
    const news = ['loadeddata', 'seeked', 'error'];
    news.forEach((name) => element.addEventListener(name, look));
    return () => news.forEach((name) => element.removeEventListener(name, look));
  }, []);
  return { video, frame };
}

function UploadedStill({ src, picture }: { src: string; picture: string }): JSX.Element {
  const { video, frame } = useFrame();
  return (
    <>
      {frame === 'shown' ? null : (
        <CoursePicture src={picture} alt="" data-waiting={frame === 'waiting' || undefined} />
      )}
      {frame === 'none' ? null : (
        <Still
          ref={video}
          src={src}
          muted
          playsInline
          preload="metadata"
          tabIndex={-1}
          aria-hidden="true"
          data-still
          data-shown={frame === 'shown' || undefined}
        />
      )}
    </>
  );
}

/**
 * What the video looks like before it plays: a frame of the uploaded file, which counts for
 * nothing, or the course's picture. A video on another site is not asked for one: that site
 * would learn of the learner before they press.
 */
export function VideoStill({ live }: { live: LivePlayable }): JSX.Element {
  const { video, durationSeconds } = live.course.course;
  return video?.uploaded === true ? (
    <UploadedStill src={addressOf(live.at, durationSeconds)} picture={live.picture} />
  ) : (
    <CoursePicture src={live.picture} alt="" />
  );
}
