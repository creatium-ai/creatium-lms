import { operator } from '../operator.js';
import { runCli } from './cli.js';

process.exitCode = await runCli(process.argv.slice(2), { ...operator, now: () => new Date() });
