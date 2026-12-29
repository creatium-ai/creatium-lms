import { type AiProviders } from '../modules/ai-provider/settings.js';
import { type Database } from '@open-lms/db';
import { type Log } from '../http/request-context.js';
import { type Mailer } from '../mail/mailer.js';
import { type MediaStore } from '../storage/media-store.js';
import { type MoveInDeps } from './deps.js';

type Env = Readonly<Record<string, string | undefined>>;

interface Given {
  db: Database;
  aiProviders?: Pick<AiProviders, 'box'>;
  media?: MediaStore;
  mailer: Mailer;
  log: Log;
}

/** Off unless MOVE_IN is true, and this LMS can keep a key and files. */
export function moveInDeps(env: Env, given: Given): MoveInDeps | undefined {
  const { db, media: store, mailer, log } = given;
  const box = given.aiProviders?.box;
  if (env.MOVE_IN !== 'true') {
    return undefined;
  }
  if (!box || !store) {
    log({
      level: 'warn',
      msg: 'MOVE_IN is off. It needs CONNECTOR_SECRETS_KEY and file storage (S3_ENDPOINT and S3_BUCKET).',
    });
    return undefined;
  }
  // The old LMS is on the internet. An address inside this server's network is a trick or a slip.
  const rules = { allowThisMachine: false, publicOnly: true };
  return { db, box, store, mailer, log, rules };
}
