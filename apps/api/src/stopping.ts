import type { DrainingHttp } from './draining-http.js';
import { closeMailer } from './invites/setup.js';
import { type Mailer } from './mail/mailer.js';
import { type RunningWork } from './running-work.js';

/** What may still be at work when the API is told to stop. */
interface Running {
  http: DrainingHttp;
  /** What the routes run, which goes on when whoever asked has left. */
  running: RunningWork;
  stopSync?: () => Promise<void> | void;
  stopMovingIn?: () => Promise<void>;
  stopMail: () => Promise<void>;
  stopNotifications?: () => Promise<void> | undefined;
  /** Every other job that looks for work now and then. */
  stopSweeps?: () => Promise<void>;
  mailer: Mailer;
  /** Sends what the work above has left for the collector. */
  endTracing?: () => Promise<void>;
}

/**
 * Takes nothing new and lets what has begun end. The mail server comes after that: a request that is
 * still inviting people needs it to the end of its list, also when nobody waits for the answer.
 * Tracing is the last, so the work that has just ended is in it.
 */
export async function stopApi(what: Running): Promise<void> {
  const { http, running, stopMovingIn, stopMail, mailer } = what;
  http.startDraining();
  const answered = new Promise((resolve) => http.server.close(resolve));
  await Promise.allSettled([
    answered,
    what.stopSync?.(),
    stopMail(),
    stopMovingIn?.(),
    what.stopNotifications?.(),
    what.stopSweeps?.(),
  ]);
  await running.ended();
  closeMailer(mailer);
  await what.endTracing?.();
}
