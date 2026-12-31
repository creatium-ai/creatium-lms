import { app, dialog } from 'electron';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';

const original = app.getPath('userData');
app.setPath('temp', original);
const { address } = await import('../sample.mjs');
// Only the packaged app opens the sample by itself. Here it arrives as a company to confirm.
process.env.DESKTOP_LMS_URL = address;
writeFileSync(
  join(original, 'paths.json'),
  JSON.stringify([app.getPath('userData'), app.getPath('sessionData')]),
);
// Exercise saved addresses with hidden windows.
await import('../../background/__tests__/profile.mjs');
// The profile answers every question with no. This one says yes to the sample.
dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false });
