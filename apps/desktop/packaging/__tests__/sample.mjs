import { app } from 'electron';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const original = app.getPath('userData');
app.setPath('temp', original);
await import('../sample.mjs');
writeFileSync(
  join(original, 'paths.json'),
  JSON.stringify([app.getPath('userData'), app.getPath('sessionData')]),
);
// Exercise saved addresses with hidden windows.
await import('../../background/__tests__/profile.mjs');
