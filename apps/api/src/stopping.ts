import { type Server } from 'node:http';
import { closeMailer } from './invites/setup.js';
import { type Mailer } from './mail/mailer.js';
import { type RunningWork } from './running-work.js';

/** What may still be at work when the API is told to stop. */
interface Running {
  server: Server;
  /** What the routes run, which goes on when whoever asked has left. */
  running: RunningWork;
  stopSync?: () => void;
  stopMovingIn?: () => Promise<void>;
  stopMail: () => Promise<void>;
  mailer: Mailer;
}

/** A busy keep-alive connection can still send requests after server.close(). */
function refuseNewRequests(server: Server): void {
  server.removeAllListeners('request');
  server.on('request', (_req, res) => {
    res.writeHead(503, { Connection: 'close' });
    res.end();
  });
}

/**
 * Takes nothing new and lets what has begun end. The mail server comes last: a request that is
 * still inviting people needs it to the end of its list, also when nobody waits for the answer.
 */
export async function stopApi(what: Running): Promise<void> {
  const { server, running, stopMovingIn, stopMail, mailer } = what;
  refuseNewRequests(server);
  what.stopSync?.();
  const answered = new Promise((resolve) => server.close(resolve));
  await Promise.allSettled([answered, stopMail(), stopMovingIn?.()]);
  await running.ended();
  closeMailer(mailer);
}
