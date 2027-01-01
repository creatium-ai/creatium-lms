import { parseArgs } from 'node:util';

export const DEFAULT_RUNS = 20;

export type Command =
  | { name: 'fill'; addressFrom?: string }
  | { name: 'measure'; runs: number; only?: string; json?: string; addressFrom?: string };

// Digits only: a number parser would also take 1e3, 0x40 and " 60 ".
const RUNS = /^[1-9]\d{0,3}$/;

const OPTIONS = {
  runs: { type: 'string' },
  only: { type: 'string' },
  json: { type: 'string' },
  'address-from': { type: 'string' },
} as const;

// pnpm passes a `--` typed before the options straight through.
const parsed = (args: readonly string[]) =>
  parseArgs({
    args: args.filter((arg) => arg !== '--'),
    allowPositionals: true,
    options: OPTIONS,
  });

function read(args: readonly string[]) {
  try {
    return parsed(args);
  } catch {
    return undefined;
  }
}

/** The command line, or nothing when it is not one of the two commands with its own options. */
export function parseCommand(args: readonly string[]): Command | undefined {
  const { values = {}, positionals = [] } = read(args) ?? {};
  const { runs = String(DEFAULT_RUNS), only, json, 'address-from': addressFrom } = values;
  const [name, ...more] = positionals;
  if (more.length > 0 || !RUNS.test(runs)) {
    return undefined;
  }
  if (name === 'measure') {
    return { name, runs: Number(runs), only, json, addressFrom };
  }
  const forMeasure = [values.runs, only, json].some((value) => value !== undefined);
  return name === 'fill' && !forMeasure ? { name, addressFrom } : undefined;
}
