import { type Log } from './http/request-context.js';

type Env = Readonly<Record<string, string | undefined>>;

interface Choice {
  name: string;
  words: readonly [string, string];
  /** What any other word counts as. */
  otherwise: string;
  /** Spaces around the word are let through where this setting is read. */
  trims?: true;
}

const onOff = (name: string): Choice => ({ name, words: ['true', 'false'], otherwise: 'false' });

const CHOICES: readonly Choice[] = [
  onOff('COMPANY_ADDRESSES'),
  onOff('COMPANY_SIGN_UP'),
  onOff('COMPANY_SHARED_ACCOUNTS'),
  onOff('MOVE_OUT'),
  onOff('MOVE_IN'),
  onOff('LIBRARY_PACKAGES'),
  onOff('MCP_ENABLED'),
  onOff('MCP_WRITE_ENABLED'),
  onOff('CONNECTORS_ENABLED'),
  onOff('WEBHOOKS_ENABLED'),
  onOff('S3_ANONYMOUS'),
  onOff('MIGRATE_ON_START'),
  onOff('DB_ONE_SCHEMA'),
  { ...onOff('FIRST_ADMIN_PAGE'), trims: true },
  {
    name: 'CONTEXT_INSTALL_MODE',
    words: ['connected', 'internal-only'],
    otherwise: 'internal-only',
  },
];

function isMistyped(env: Env, { name, words, trims }: Choice): boolean {
  const given = (trims ? env[name]?.trim() : env[name]) ?? '';
  return given !== '' && !words.includes(given);
}

const SLASH_TOO_MANY = /\/$|[^:]\/\//;

/**
 * Says at start which settings hold a word nobody reads, so that a typing mistake is not found only
 * by what is missing later. Nothing is changed or stopped. A value is never repeated: it can be
 * something pasted into the wrong line.
 */
export function logMistypedSettings(env: Env, log: Log): void {
  for (const choice of CHOICES.filter((one) => isMistyped(env, one))) {
    const [one, other] = choice.words;
    const msg = `${choice.name} is neither ${one} nor ${other}. It counts as ${choice.otherwise}.`;
    log({ level: 'warn', msg });
  }
  // Tokens carry the address letter by letter. It is not mended here, as another sign-in server's own
  // address may end in a slash.
  if (SLASH_TOO_MANY.test(env.OIDC_ISSUER ?? '')) {
    log({
      level: 'error',
      msg: 'OIDC_ISSUER has a slash too many, at its end or in the middle. Nobody can sign in unless the sign-in server writes its address the same way. Compose makes it from KC_HOSTNAME, which takes no slash at its end.',
    });
  }
}
