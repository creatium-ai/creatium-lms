import { markOld, timesClosed } from './old-page';

const NO_ACTION = 'x-nextjs-action-not-found';
const OUR_FILES = '/_next/static/';
const NOT_THERE = 404;
const PRESSES = ['click', 'keydown'] as const;
let lastPress = timesClosed();

/** Next.js marks its answer when the server has no such action, so nothing was done. */
export async function noticeAnswer(pending: Promise<Response>): Promise<Response> {
  const step = lastPress;
  const answer = await pending;
  if (answer.headers.get(NO_ACTION) === '1' && step === timesClosed()) {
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

/**
 * Looks at every script and style sheet of our own that does not load. After the notice was closed,
 * only once the person did something more: what fails before that still belongs to the step it told.
 */
export function watchFiles(): () => void {
  lastPress = timesClosed();
  // Heard before the notice closes, so the press that closes it does not count.
  const pressed = (): void => void (lastPress = timesClosed());
  const failed = ({ target }: Event): void => {
    const file = fileOf(target);
    if (file !== null && lastPress === timesClosed()) {
      void lookFor(file);
    }
  };
  // Such an event does not bubble.
  window.addEventListener('error', failed, true);
  PRESSES.forEach((press) => window.addEventListener(press, pressed, true));
  return () => {
    window.removeEventListener('error', failed, true);
    PRESSES.forEach((press) => window.removeEventListener(press, pressed, true));
  };
}
