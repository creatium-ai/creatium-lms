import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { createDb } from './index.js';
import { type Database } from './sign-in.js';

export interface Operator {
  env: Record<string, string | undefined>;
  out: (line: string) => void;
  readFile: (path: string) => string | undefined;
  connect: (url: string) => { db: Database; close: () => Promise<void> };
}

// A checkout's file supplies only the address. It cannot authorise a command.
export function databaseUrl(
  addressFrom: string | undefined,
  deps: Pick<Operator, 'env' | 'readFile'>,
) {
  const own = deps.env.DATABASE_URL;
  if (own || !addressFrom) {
    return own;
  }
  return parseEnv(deps.readFile(addressFrom) ?? '').DATABASE_URL;
}

export const operator: Operator = {
  env: process.env,
  out: (line) => {
    process.stdout.write(`${line}\n`);
  },
  readFile: (path) => {
    try {
      return readFileSync(path, 'utf8');
    } catch {
      return undefined;
    }
  },
  connect: (url) => {
    const db = createDb(url);
    return { db, close: () => db.$client.end() };
  },
};
