import { randomBytes } from 'node:crypto';
import { type Database } from '@open-lms/db';
import { describe, expect, it } from 'vitest';
import { type LogEntry } from '../../http/request-context.js';
import { fakeMailer } from '../../mail/mailer.js';
import { secretBox } from '../../modules/secrets/secret-box.js';
import { memoryMediaStore } from '../../storage/memory-multipart.js';
import { moveInDeps } from '../settings.js';

const box = secretBox(randomBytes(32));
const media = memoryMediaStore();

function setUp(env: Record<string, string>, own: { box?: typeof box; media?: typeof media }) {
  const lines: LogEntry[] = [];
  const deps = moveInDeps(env, {
    db: {} as Database,
    aiProviders: { box: own.box },
    media: own.media,
    mailer: fakeMailer(),
    log: (line) => lines.push(line),
  });
  return { isOn: deps !== undefined, lines };
}

describe('the log at start about MOVE_IN', () => {
  it.each([
    ['a key', { media }],
    ['file storage', { box }],
    ['either', {}],
  ])('says what is needed when it is on without %s', (_, own) => {
    const { isOn, lines } = setUp({ MOVE_IN: 'true' }, own);
    expect(isOn).toBe(false);
    expect(lines).toEqual([
      {
        level: 'warn',
        msg: 'MOVE_IN is off. It needs CONNECTOR_SECRETS_KEY and file storage (S3_ENDPOINT and S3_BUCKET).',
      },
    ]);
  });

  it('is quiet when moving in works, and when nobody asked for it', () => {
    expect(setUp({ MOVE_IN: 'true' }, { box, media })).toEqual({ isOn: true, lines: [] });
    expect(setUp({ MOVE_IN: 'false' }, {})).toEqual({ isOn: false, lines: [] });
    expect(setUp({}, {})).toEqual({ isOn: false, lines: [] });
  });
});
