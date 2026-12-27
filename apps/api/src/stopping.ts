import { type Server } from 'node:http';
import { closeMailer } from './invites/setup.js';
import { type Mailer } from './mail/mailer.js';

/** What may still be at work when the API is told to stop. */
interface Running {
  server: Server;
  stopMovingIn?: () => Promise<void>;
  stopMail: () => Promise<void>;
  mailer: Mailer;
}

/** Node goes on serving a connection that was busy when it closed, for as long as more is asked. */
function answerOnceMore(server: Server): void {
  server.prependListener('request', (_req, res) => {
    res.shouldKeepAlive = false;
  });
}

/**
 * Takes nothing new and lets what has begun end. The mail server comes last: a request that is
 * still inviting people needs it until its answer.
 */
export async function stopApi({ server, stopMovingIn, stopMail, mailer }: Running): Promise<void> {
  answerOnceMore(server);
  const answered = new Promise((resolve) => server.close(resolve));
  await Promise.allSettled([answered, stopMail(), stopMovingIn?.()]);
  closeMailer(mailer);
}
