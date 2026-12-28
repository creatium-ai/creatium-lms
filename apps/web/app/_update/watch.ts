import { markOld, timesClosed } from './old-page';

const NO_ACTION = 'x-nextjs-action-not-found';
const OUR_FILES = '/_next/static/';
const NOT_THERE = 404;

/** Next.js marks its answer when the server has no such action, so nothing was done. */
export function noticeAnswer(answer: Response): Response {
  if (answer.headers.get(NO_ACTION) === '1') {
    markOld();
  }
  return answer;
}

function fileOf(target: EventTarget | null): string | null {
  const address = target instanceof HTMLScriptElement ? target.src : '';
  const url = target instanceof HTMLLinkElement ? target.href : address;
  return url.startsWith(`${window.location.origin}${OUR_FILES}`) ? url : null;
}

/** For a file that it does not have, the server gives a page of its own, and that with a 200. */
function isGone({ status, ok, redirected, headers }: Response): boolean {
  const isPage = headers.get('content-type')?.startsWith('text/html') ?? false;
  return status === NOT_THERE || (ok && !redirected && isPage);
}

/** A failed script does not say why. Only a server that answers without the file was updated. */
async function lookFor(file: string): Promise<void> {
  const step = timesClosed();
  const answer = await fetch(file, { method: 'HEAD', cache: 'no-store' }).catch(() => null);
  // One step can miss several scripts. The first of them has said it. A later step says it again.
  if (answer !== null && isGone(answer) && step === timesClosed()) {
    markOld();
  }
}

/** Looks at every script and style sheet of our own that does not load. */
export function watchFiles(): () => void {
  const failed = ({ target }: Event): void => {
    const file = fileOf(target);
    if (file !== null) {
      void lookFor(file);
    }
  };
  // Such an event does not bubble.
  window.addEventListener('error', failed, true);
  return () => window.removeEventListener('error', failed, true);
}
