import { createInterface } from 'node:readline';
import { text } from 'node:stream/consumers';
import { operator } from '../operator.js';
import { runCompanies } from './cli.js';

process.exitCode = await runCompanies(process.argv.slice(2), {
  ...operator,
  readInput: () => text(process.stdin),
  async confirm(word, warning) {
    const lines = createInterface({ input: process.stdin, output: process.stdout });
    try {
      operator.out(`${warning} Type ${word} again to go on.`);
      for await (const line of lines) {
        return line;
      }
      return undefined;
    } finally {
      lines.close();
    }
  },
});
