// For `pnpm dev` and the tests, which have no built code. A build leaves this file out.
import { register } from 'tsx/esm/api';

register();
await import('./worker.ts');
