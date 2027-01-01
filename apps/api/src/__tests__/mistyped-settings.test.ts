import { describe, expect, it } from 'vitest';
import { type LogEntry } from '../http/request-context.js';
import { logMistypedSettings } from '../mistyped-settings.js';

const ISSUER = 'https://auth.example.org/realms/lms';
const SWITCHES = [
  'COMPANY_ADDRESSES',
  'COMPANY_SIGN_UP',
  'COMPANY_SHARED_ACCOUNTS',
  'MOVE_OUT',
  'MOVE_IN',
  'LIBRARY_PACKAGES',
  'MCP_ENABLED',
  'MCP_WRITE_ENABLED',
  'CONNECTORS_ENABLED',
  'WEBHOOKS_ENABLED',
  'S3_ANONYMOUS',
  'MIGRATE_ON_START',
  'DB_ONE_SCHEMA',
  'FIRST_ADMIN_PAGE',
];

function linesFor(env: Record<string, string | undefined>): LogEntry[] {
  const lines: LogEntry[] = [];
  logMistypedSettings(env, (line) => lines.push(line));
  return lines;
}

describe('a switch that is neither true nor false', () => {
  it.each(SWITCHES)('%s is named, with what it counts as', (name) => {
    expect(linesFor({ [name]: 'True' })).toEqual([
      { level: 'warn', msg: `${name} is neither true nor false. It counts as false.` },
    ]);
  });

  it.each(['TRUE', 'yes', '1', 'on', 'true,'])('is said for %s, without the value', (value) => {
    const [line, ...more] = linesFor({ MOVE_OUT: value });
    expect(more).toEqual([]);
    expect(line?.msg).toMatch(/^MOVE_OUT /);
    expect(line?.msg).not.toContain(value);
  });

  it('gets one line for each', () => {
    expect(linesFor({ MOVE_OUT: 'yes', COMPANY_ADDRESSES: 'yes', MOVE_IN: 'true' })).toHaveLength(
      2,
    );
  });

  it.each([undefined, '', 'true', 'false'])('is not said for %j', (value) => {
    expect(linesFor(Object.fromEntries(SWITCHES.map((name) => [name, value])))).toEqual([]);
  });

  it('is not said where a space beside the word is let through', () => {
    expect(linesFor({ FIRST_ADMIN_PAGE: ' true' })).toEqual([]);
    expect(linesFor({ MOVE_IN: ' true' })).toHaveLength(1);
  });
});

describe('CONTEXT_INSTALL_MODE', () => {
  it('is named when it is not one of its two words', () => {
    expect(linesFor({ CONTEXT_INSTALL_MODE: 'Connected' })).toEqual([
      {
        level: 'warn',
        msg: 'CONTEXT_INSTALL_MODE is neither connected nor internal-only. It counts as internal-only.',
      },
    ]);
  });

  it.each([undefined, '', 'connected', 'internal-only'])('is not named for %j', (mode) => {
    expect(linesFor({ CONTEXT_INSTALL_MODE: mode })).toEqual([]);
  });
});

describe('the address of sign-in', () => {
  it.each([
    `${ISSUER}/`,
    'https://auth.example.org//realms/lms',
    'http://localhost:8080//realms/lms',
  ])('is an error to look at for %s, without the address', (issuer) => {
    const [line, ...more] = linesFor({ OIDC_ISSUER: issuer });
    expect(more).toEqual([]);
    expect(line?.level).toBe('error');
    expect(line?.msg).toMatch(/^OIDC_ISSUER has a slash too many/);
    expect(line?.msg).toContain('KC_HOSTNAME');
    expect(line?.msg).not.toMatch(/example\.org|localhost/);
  });

  it.each([undefined, '', ISSUER, 'http://localhost:8080/realms/lms', 'https://id.example.org'])(
    'is fine as %j',
    (issuer) => {
      expect(linesFor({ OIDC_ISSUER: issuer })).toEqual([]);
    },
  );
});
