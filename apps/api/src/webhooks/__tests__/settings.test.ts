import { describe, expect, it } from 'vitest';
import { type Log } from '../../http/request-context.js';
import { secretBox } from '../../modules/secrets/secret-box.js';
import { loadWebhooks } from '../settings.js';

const box = secretBox(Buffer.alloc(32, 1));
const ON = { WEBHOOKS_ENABLED: 'true' };
function load(env: Record<string, string>, withBox = true) {
  const lines: Parameters<Log>[0][] = [];
  const loaded = loadWebhooks(env, withBox ? box : undefined, (line) => lines.push(line));
  return { loaded, lines };
}

describe('the switch for webhooks', () => {
  it.each([{}, { WEBHOOKS_ENABLED: '' }, { WEBHOOKS_ENABLED: 'false' }, { WEBHOOKS_ENABLED: '1' }])(
    'is off with %j',
    (env: Record<string, string>) => {
      expect(load(env).loaded).toEqual({ broken: false });
    },
  );

  it('is on with the key that seals the secrets, and never calls this machine', () => {
    const { loaded, lines } = load(ON);
    expect(loaded).toEqual({ on: { box, rules: { allowThisMachine: false } }, broken: false });
    expect(lines).toEqual([{ level: 'info', msg: 'webhooks on' }]);
  });

  it('stays off without that key, and says which setting is missing', () => {
    const { loaded, lines } = load(ON, false);
    expect(loaded).toEqual({ broken: true });
    expect(lines).toEqual([
      { level: 'error', msg: expect.stringContaining('CONNECTOR_SECRETS_KEY') },
    ]);
  });

  it('calls this machine only when a developer asks for it', () => {
    const rulesOf = (word: string) =>
      load({ ...ON, WEBHOOKS_ALLOW_THIS_MACHINE: word }).loaded.on?.rules;
    expect(rulesOf('true')).toEqual({ allowThisMachine: true });
    expect(rulesOf('yes')).toEqual({ allowThisMachine: false });
  });
});
