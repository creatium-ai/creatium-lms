import { operator } from '../operator.js';
import { runJobs } from './cli.js';

try {
  process.exitCode = await runJobs(process.argv.slice(2), operator);
} catch {
  operator.out('The background jobs command could not finish.');
  process.exitCode = 1;
}
