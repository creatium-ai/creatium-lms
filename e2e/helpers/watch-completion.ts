import type { Page } from '@playwright/test';

export interface Playback {
  /** The video was running at the moment the page said the course is completed. */
  playingWhenSaid: boolean | null;
  /** How often it was paused before its end. */
  stops: number;
}

type Watched = Window & { playback?: Playback };

/** Follows the video from before it starts, and gives what was seen of it when asked. */
export async function watchCompletion(page: Page): Promise<() => Promise<Playback | undefined>> {
  await page.evaluate(() => {
    const seen: Playback = { playingWhenSaid: null, stops: 0 };
    (window as Watched).playback = seen;
    const onPause = ({ target }: Event) => {
      seen.stops += (target as HTMLVideoElement).ended ? 0 : 1;
    };
    // Media events do not bubble: they are caught on their way down.
    document.addEventListener('pause', onPause, true);
    const look = () => {
      const statuses = [...document.querySelectorAll('[role="status"]')];
      const isSaid = statuses.some((one) => one.textContent?.includes('Course completed'));
      const video = document.querySelector('video');
      if (isSaid && seen.playingWhenSaid === null) {
        seen.playingWhenSaid = video !== null && !video.paused && !video.ended;
      }
    };
    const watched = { subtree: true, childList: true, characterData: true };
    new MutationObserver(look).observe(document.body, watched);
  });
  return () => page.evaluate(() => (window as Watched).playback);
}
