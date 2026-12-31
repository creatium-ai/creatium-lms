import { databaseUrl, type Operator } from '../operator.js';
import { requestRetry } from './retry.js';
import { JOB_NAMES, readJobs, type JobName } from './runs.js';

const USAGE = 'Use db:jobs list or db:jobs retry <job> <run-id>.';
const RUN_ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const isJob = (name: string | undefined): name is JobName =>
  JOB_NAMES.some((known) => known === name);

const SOURCE = '--address-from=';
type Command = { verb: 'list' } | { verb: 'retry'; name: JobName; runId: string };

function commandOf(args: readonly string[]): Command | undefined {
  const [verb = 'list', name, runId, ...extra] = args.filter((arg) => !arg.startsWith(SOURCE));
  if (verb === 'list' && name === undefined) {
    return { verb };
  }
  if (verb === 'retry' && isJob(name) && runId && RUN_ID.test(runId) && !extra.length) {
    return { verb, name, runId };
  }
  return undefined;
}

export async function runJobs(args: readonly string[], operator: Operator): Promise<number> {
  const command = commandOf(args);
  if (!command) {
    operator.out(USAGE);
    return 2;
  }
  const source = args.find((arg) => arg.startsWith(SOURCE))?.slice(SOURCE.length);
  const url = databaseUrl(source, operator);
  if (!url) {
    operator.out('No database address was configured.');
    return 2;
  }
  const connection = operator.connect(url);
  try {
    if (command.verb === 'list') {
      operator.out(JSON.stringify(await readJobs(connection.db), null, 2));
      return 0;
    }
    const answer = await requestRetry(connection.db, command.name, command.runId);
    operator.out(answer);
    return answer === 'refused' ? 1 : 0;
  } finally {
    await connection.close();
  }
}
