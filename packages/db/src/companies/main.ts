import { createInterface } from 'node:readline';
import { operator } from '../operator.js';
import { runCompanies } from './cli.js';

process.exitCode = await runCompanies(process.argv.slice(2), {
  ...operator,
  async confirm(slug) {
    const lines = createInterface({ input: process.stdin, output: process.stdout });
    try {
      operator.out(`Everyone at ${slug} will lose access. Type ${slug} again to close it.`);
      for await (const line of lines) {
        return line;
      }
      return undefined;
    } finally {
      lines.close();
    }
  },
});
