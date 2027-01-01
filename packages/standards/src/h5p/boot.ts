import { keepResults, type LmsApi } from './keep.js';
import { type H5pStatement } from './results.js';

// The page at `/s/<token>/h5p`, in the frame of our SCORM page. It plays the .h5p file that was
// unpacked to `f/` beside it, and what the content reports goes to the API of that SCORM page.

interface PlayerOptions {
  h5pJsonPath: string;
  frameJs: string;
  frameCss: string;
}

/** What the scripts of the player put on the page. */
interface PlayerWindow {
  H5PStandalone?: { H5P: new (at: HTMLElement, options: PlayerOptions) => unknown };
  H5P?: {
    externalDispatcher: {
      on: (type: 'xAPI', hear: (event: { data: { statement: H5pStatement } }) => void) => void;
    };
  };
}

const SAVE_EVERY = 60_000;
const here = new URL('./', location.href);

const addressOf = (path: string | undefined): string => new URL(path ?? '', here).href;

async function start(at: HTMLElement): Promise<void> {
  const page = window as unknown as PlayerWindow;
  const { API: api } = window.parent as unknown as { API?: LmsApi };
  if (!page.H5PStandalone || !api) {
    throw new Error('the player did not load');
  }
  const { frameScript, frameStyles } = at.dataset;
  await new page.H5PStandalone.H5P(at, {
    h5pJsonPath: new URL('f', here).href,
    frameJs: addressOf(frameScript),
    frameCss: addressOf(frameStyles),
  });
  const { hear, saveTime } = keepResults(api, () => performance.now());
  page.H5P?.externalDispatcher.on('xAPI', ({ data }) => hear(data.statement));
  setInterval(saveTime, SAVE_EVERY);
  window.addEventListener('pagehide', saveTime);
}

const place = document.getElementById('h5p');
if (place) {
  start(place).catch(() => {
    place.hidden = true;
    document.getElementById('h5p-trouble')?.removeAttribute('hidden');
  });
}
